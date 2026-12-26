// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";

import {IOpenFourRegistryAdmin, TopengDeployer} from "../script/TopengDeployer.sol";
import {TopengRegistry} from "../contracts/TopengRegistry.sol";
import {TopengToken} from "../contracts/TopengToken.sol";
import {OpenFourTypes} from "../contracts/openfour/libraries/OpenFourTypes.sol";

interface IOpenFourCoreLive {
    function createToken(bytes calldata createArgs, bytes calldata signature) external payable returns (address);
    function buyByBudget(address token, uint256 maxPay, uint256 minOut, uint256 options, bytes calldata proof)
        external
        payable;
    function buy(address token, uint256 amount, uint256 maxPay, uint256 options, bytes calldata proof)
        external
        payable;
    error CoreErrTradeRejected();

    function setSigner(address signer) external;
}

interface IWBNB {
    function deposit() external payable;
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @notice Runs against the real OpenFour contracts on a fork of BSC testnet. Only the owner and
///         create signer of that fork are impersonated.
contract TopengForkTest is Test, TopengDeployer {
    address internal constant CORE = 0xd6DAC7815A3B007822E0829bcDB3f193041285Db;
    address internal constant REGISTRY = 0xE5014c0616e528B0ABF7CC120A58032c1FbE7060;
    address internal constant OPENFOUR_OWNER = 0xCcFC8E153bd979C0373B5C818aF191b2Bfc9fA14;
    address internal constant WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;
    uint256 internal constant RAISE = 1 ether;
    uint256 internal constant LOCK = 3 days;

    Deployment internal d;
    TopengRegistry internal records;
    uint256 internal signerKey;
    uint256 internal requestId;
    uint256[] internal leaves;
    address internal buyer = makeAddr("buyer");

    function setUp() public {
        vm.createSelectFork(vm.envOr("BSC_TESTNET_RPC", string("https://bsc-testnet.publicnode.com")));
        address signer;
        (signer, signerKey) = makeAddrAndKey("topeng create signer");

        vm.startPrank(OPENFOUR_OWNER);
        IOpenFourCoreLive(CORE).setSigner(signer);
        d = _deployTopeng(
            Settings(REGISTRY, CORE, WBNB, RAISE, 2, 7 days, LOCK),
            IOpenFourRegistryAdmin(REGISTRY).getPreset(BONDING_PRESET_ID),
            OPENFOUR_OWNER
        );
        vm.stopPrank();
        records = d.records;

        vm.deal(buyer, 100 ether);
        vm.startPrank(buyer);
        IWBNB(WBNB).deposit{value: 90 ether}();
        IWBNB(WBNB).approve(CORE, type(uint256).max);
        vm.stopPrank();
    }

    function test_noBuyBeforeTheCreatorAttaches() public {
        address token = _launch(makeAddr("creator"), RAISE);
        vm.expectRevert(IOpenFourCoreLive.CoreErrTradeRejected.selector);
        IOpenFourCoreLive core = IOpenFourCoreLive(CORE);
        vm.prank(buyer);
        core.buy(token, 1e21, 1 ether, 0, "");
    }

    /// Two earlier launches graduate; a third, fresh wallet shows tier 1 without saying which was its own.
    function test_recordMovesToAFreshWalletAndCannotBeReused() public {
        address first = makeAddr("first wallet");
        _graduate(first, 111);
        _graduate(makeAddr("another dev"), 222);
        assertEq(records.unusedRecords(1), 2);

        address fresh = makeAddr("fresh wallet");
        address token = _launch(fresh, RAISE);
        (bytes memory proof, uint256 root, uint256 nullifier, uint256 nextInner) = _prove(111, 333, token);

        // The proof is bound to this token and next record.
        address other = _launch(fresh, RAISE);
        vm.prank(fresh);
        vm.expectRevert();
        records.attachProven(other, 1, root, nullifier, nextInner, proof);
        // And to the tier it was made for.
        vm.prank(fresh);
        vm.expectRevert();
        records.attachProven(token, 2, root, nullifier, nextInner, proof);

        // Nor can the same nullifier be spent twice under a second encoding.
        uint256 aliased = nullifier + 21888242871839275222246405745257275088548364400416034343698204186575808495617;
        vm.prank(fresh);
        vm.expectRevert(TopengRegistry.BadNullifier.selector);
        records.attachProven(token, 1, root, aliased, nextInner, proof);

        vm.prank(fresh);
        records.attachProven(token, 1, root, nullifier, nextInner, proof);
        (,, uint32 tier,) = records.launches(token);
        assertEq(tier, 1);
        assertEq(records.unusedRecords(1), 1);
        _buy(token, 0.1 ether);

        vm.prank(fresh);
        vm.expectRevert(TopengRegistry.NullifierSpent.selector);
        records.attachProven(other, 1, root, nullifier, nextInner, proof);
    }

    function test_creatorWalletIsLockedAndCannotAttachForOthers() public {
        address creator = makeAddr("creator");
        address token = _launch(creator, RAISE);

        vm.expectRevert(TopengRegistry.NotCreator.selector);
        records.attachFresh(token, 1);
        vm.prank(creator);
        records.attachFresh(token, 1);

        _buy(token, 0.1 ether);
        uint256 held = IERC20(token).balanceOf(buyer);
        vm.prank(buyer);
        assertTrue(IERC20(token).transfer(creator, held));

        uint256 until = TopengToken(token).lockedUntil();
        vm.expectRevert(abi.encodeWithSelector(TopengToken.CreatorLocked.selector, until));
        vm.prank(creator);
        IERC20(token).transfer(buyer, held);

        vm.warp(until);
        vm.prank(creator);
        assertTrue(IERC20(token).transfer(buyer, held));
    }

    function test_cheapRaiseEarnsNothingAndFailedLaunchGainsNoTier() public {
        address creator = makeAddr("creator");
        address cheap = _launch(creator, RAISE / 10);
        vm.prank(creator);
        vm.expectRevert(TopengRegistry.RaiseTooSmall.selector);
        records.attachFresh(cheap, 1);

        address token = _launch(creator, RAISE);
        vm.prank(creator);
        records.attachFresh(token, 1);
        vm.expectRevert(TopengRegistry.NotSettleable.selector);
        records.settle(token);
        vm.warp(block.timestamp + 7 days);
        vm.expectRevert(TopengRegistry.NotCreator.selector);
        records.settle(token);
        vm.prank(creator);
        records.settle(token);
        assertEq(records.leafCount(), 0);
    }

    /// A record shown on a launch that never sells out comes back one tier lower: tier 1 is gone.
    function test_failedLaunchCostsATier() public {
        _graduate(makeAddr("first wallet"), 111);
        _graduate(makeAddr("another dev"), 222);
        address fresh = makeAddr("fresh wallet");
        address token = _launch(fresh, RAISE);
        (bytes memory proof, uint256 root, uint256 nullifier, uint256 nextInner) = _prove(111, 333, token);
        vm.prank(fresh);
        records.attachProven(token, 1, root, nullifier, nextInner, proof);

        vm.warp(block.timestamp + 7 days);
        vm.prank(fresh);
        records.settle(token);
        assertEq(records.leafCount(), 2, "a failed tier 1 launch must not return a record");
        assertEq(records.unusedRecords(1), 1);
    }

    function test_smallAnonymitySetIsRefused() public {
        _graduate(makeAddr("only dev"), 111);
        address creator = makeAddr("fresh");
        address token = _launch(creator, RAISE);
        uint256 root = records.root();
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(TopengRegistry.SetTooSmall.selector, 1, 2));
        records.attachProven(token, 1, root, 1, 1, "");
    }

    function _launch(address creator, uint256 raise) internal returns (address token) {
        OpenFourTypes.CreateTokenArgs memory args;
        args.requestId = ++requestId;
        args.presetId = TOPENG_PRESET_ID;
        args.validTimestamp = block.timestamp + 1 hours;
        args.initParams.name = "Mask";
        args.initParams.symbol = "MASK";
        args.initParams.maxSupply = 1e28;
        args.initParams.saleAmount = 8e27;
        args.initParams.raiseAmount = raise;
        args.initParams.quoteAsset = WBNB;
        bytes memory createArgs = abi.encode(args);

        bytes32 digest = keccak256(
            abi.encodePacked("createOpenFourToken", block.chainid, creator, keccak256(createArgs))
        );
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(signerKey, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)));
        vm.prank(creator);
        token = IOpenFourCoreLive(CORE).createToken(createArgs, abi.encodePacked(r, s, v));
    }

    function _buy(address token, uint256 budget) internal {
        vm.prank(buyer);
        IOpenFourCoreLive(CORE).buyByBudget(token, budget, 0, 0, "");
    }

    /// Launch, attach with no record, sell out the curve, settle.
    function _graduate(address creator, uint256 nextSecret) internal returns (address token) {
        token = _launch(creator, RAISE);
        uint256 inner = _inner(nextSecret);
        vm.prank(creator);
        records.attachFresh(token, inner);
        for (uint256 i; i < 4 && TopengToken(token).tokenPhase() != OpenFourTypes.Phase.Migrated; ++i) {
            _buy(token, 2 ether);
        }
        records.settle(token);
        leaves.push(PoseidonT3.hash([inner, uint256(1)]));
        assertEq(records.leafCount(), leaves.length);
    }

    /// Poseidon of one input, from the same JS the web app uses.
    function _inner(uint256 secret) internal returns (uint256) {
        string[] memory cmd = new string[](3);
        cmd[0] = "node";
        cmd[1] = "script/inner.ts";
        cmd[2] = vm.toString(secret);
        return abi.decode(vm.ffi(cmd), (uint256));
    }

    function _prove(uint256 secret, uint256 nextSecret, address token)
        internal
        returns (bytes memory proof, uint256 root, uint256 nullifier, uint256 nextInner)
    {
        string memory list = vm.toString(leaves[0]);
        for (uint256 i = 1; i < leaves.length; ++i) {
            list = string.concat(list, ",", vm.toString(leaves[i]));
        }
        string[] memory cmd = new string[](7);
        cmd[0] = "node";
        cmd[1] = "script/prove.ts";
        cmd[2] = vm.toString(secret);
        cmd[3] = "1";
        cmd[4] = vm.toString(nextSecret);
        cmd[5] = vm.toString(token);
        cmd[6] = list;
        (proof, root, nullifier, nextInner) = abi.decode(vm.ffi(cmd), (bytes, uint256, uint256, uint256));
        assertEq(root, records.root(), "off-chain tree differs from the registry");
    }
}
