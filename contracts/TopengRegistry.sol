// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";
import {IOpenFourToken} from "./openfour/interfaces/IOpenFourToken.sol";
import {OpenFourTypes} from "./openfour/libraries/OpenFourTypes.sol";

/// @dev The head of `OpenFourCore.tokens()`: only the words up to `quoteAsset`. The two dynamic
///      fields (name, symbol) occupy one offset word each.
interface ILaunchConfigs {
    function tokens(address token)
        external
        view
        returns (
            uint256 version,
            address creator,
            uint256 presetId,
            address token_,
            uint256 nameOffset,
            uint256 symbolOffset,
            uint256 maxSupply,
            uint256 saleAmount,
            uint256 raiseAmount,
            address quoteAsset
        );
}

interface IRecordVerifier {
    function verify(bytes calldata proof, bytes32[] calldata publicInputs) external returns (bool);
}

/// @title TopengRegistry
/// @notice Anonymous graduation records for OpenFour creators.
/// @dev A record is a leaf `Poseidon(Poseidon(secret), tier)` in an append-only tree. Using a record
///      reveals its tier and a nullifier, never which leaf it was. The launch that used it gives the
///      next leaf once it settles, so the record moves from one fresh wallet to the next.
contract TopengRegistry {
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 public constant DEPTH = 16;
    uint256 public constant ROOT_HISTORY = 64;

    ILaunchConfigs public immutable CORE;
    IRecordVerifier public immutable VERIFIER;
    address public immutable WBNB;
    /// @notice OpenFour preset whose token locks the creator and whose trade module reads this registry.
    uint256 public immutable PRESET_ID;
    /// @notice Smallest raise (in WBNB) a launch must target.
    /// @dev A creator can fill their own curve from other wallets and sell after migration, so a
    ///      graduation costs fees and slippage on at least this volume, not the whole amount.
    ///      A tier means "sold out its curve", never "had real buyers".
    uint256 public immutable MIN_RAISE;
    /// @notice A record can only be used while at least this many unused records share its tier.
    uint256 public immutable MIN_SET;
    /// @notice After this long without graduating, the record comes back one tier lower.
    uint256 public immutable SETTLE_DEADLINE;

    struct Launch {
        uint256 nextInner;
        uint64 attachedAt;
        uint32 tier;
        bool settled;
    }

    mapping(address token => Launch) public launches;
    mapping(uint256 nullifier => bool) public nullifierUsed;
    mapping(uint256 tier => uint256) public unusedRecords;

    uint256 public leafCount;
    uint256 public root;
    mapping(uint256 root_ => bool) private _isRecentRoot;
    uint256[ROOT_HISTORY] private _rootRing;
    uint256[DEPTH] private _filled;
    uint256[DEPTH] private _zeros;

    event Attached(address indexed token, uint256 tier);
    /// @notice Lets a browser find its spent keys without asking the RPC about each one.
    event Spent(uint256 nullifier);
    event Settled(address indexed token, bool graduated);
    /// @notice The leaf list rebuilds the tree off chain.
    event RecordAdded(uint256 indexed index, uint256 leaf, uint256 tier);

    error NotCreator();
    error WrongPreset();
    error WrongQuoteAsset();
    error RaiseTooSmall();
    error AlreadyAttached();
    error BadInner();
    error UnknownRoot();
    error NullifierSpent();
    error BadNullifier();
    error SetTooSmall(uint256 unused, uint256 required);
    error BadTier();
    error BadProof();
    error NotAttached();
    error AlreadySettled();
    error NotSettleable();
    error TreeFull();
    error ZeroAddress();

    constructor(
        ILaunchConfigs core,
        IRecordVerifier verifier,
        address wbnb,
        uint256 presetId,
        uint256 minRaise,
        uint256 minSet,
        uint256 settleDeadline
    ) {
        if (wbnb == address(0)) revert ZeroAddress();
        CORE = core;
        VERIFIER = verifier;
        WBNB = wbnb;
        PRESET_ID = presetId;
        MIN_RAISE = minRaise;
        MIN_SET = minSet;
        SETTLE_DEADLINE = settleDeadline;

        uint256 zero = 0;
        for (uint256 i = 0; i < DEPTH; ++i) {
            _zeros[i] = zero;
            _filled[i] = zero;
            // PoseidonT3 is a fixed, stateless library.
            // forge-lint: disable-next-line(calls-loop)
            zero = PoseidonT3.hash([zero, zero]);
        }
        root = zero;
        _isRecentRoot[zero] = true;
        _rootRing[0] = zero;
    }

    function isAttached(address token) external view returns (bool) {
        return launches[token].attachedAt != 0;
    }

    function isKnownRoot(uint256 root_) public view returns (bool) {
        return _isRecentRoot[root_];
    }

    /// @notice First launch, or a launch that shows no record.
    function attachFresh(address token, uint256 nextInner) external {
        _attach(token, 0, nextInner);
    }

    /// @notice Show a record of `tier` graduations on `token` without saying which launches earned it.
    function attachProven(
        address token,
        uint256 tier,
        uint256 root_,
        uint256 nullifier,
        uint256 nextInner,
        bytes calldata proof
    ) external {
        if (tier == 0 || tier > type(uint32).max) revert BadTier();
        if (!isKnownRoot(root_)) revert UnknownRoot();
        // `nullifier + FIELD` is the same field element, so it must not pass as a new one.
        if (nullifier >= FIELD) revert BadNullifier();
        if (nullifierUsed[nullifier]) revert NullifierSpent();
        uint256 unused = unusedRecords[tier];
        if (unused < MIN_SET) revert SetTooSmall(unused, MIN_SET);

        nullifierUsed[nullifier] = true;
        emit Spent(nullifier);
        unusedRecords[tier] = unused - 1;
        _attach(token, tier, nextInner);

        bytes32[] memory inputs = new bytes32[](5);
        inputs[0] = bytes32(root_);
        inputs[1] = bytes32(nullifier);
        inputs[2] = bytes32(tier);
        inputs[3] = bytes32(nextInner);
        inputs[4] = bytes32(uint256(uint160(token)));
        if (!VERIFIER.verify(proof, inputs)) revert BadProof();
    }

    /// @notice Turn a finished launch into the next record. Anyone may settle a graduated launch.
    ///         Only its creator may give up on one, so nobody else can cancel the next tier.
    /// @dev A launch that never sold out costs a tier, so a shown record is not free to burn.
    ///      The lower record joins a different crowd, and tier 1 falls back to no record at all.
    function settle(address token) external {
        Launch storage launch = launches[token];
        if (launch.attachedAt == 0) revert NotAttached();
        if (launch.settled) revert AlreadySettled();

        // The preset's bonding migration only runs once the whole raise is in.
        bool graduated = IOpenFourToken(token).tokenPhase() == OpenFourTypes.Phase.Migrated;
        // The deadline is days long, so validator drift does not matter.
        // forge-lint: disable-next-line(block-timestamp)
        if (!graduated) {
            // forge-lint: disable-next-line(block-timestamp)
            if (block.timestamp < launch.attachedAt + SETTLE_DEADLINE) revert NotSettleable();
            _checkLaunch(token);
        }

        launch.settled = true;
        uint256 tier = launch.tier;
        uint256 newTier = graduated ? tier + 1 : (tier == 0 ? 0 : tier - 1);
        emit Settled(token, graduated);
        if (newTier != 0) _addRecord(PoseidonT3.hash([launch.nextInner, newTier]), newTier);
    }

    function _attach(address token, uint256 tier, uint256 nextInner) private {
        _checkLaunch(token);
        if (launches[token].attachedAt != 0) revert AlreadyAttached();
        if (nextInner == 0 || nextInner >= FIELD) revert BadInner();

        // `tier` is bounded by the caller.
        // forge-lint: disable-next-line(unsafe-typecast)
        launches[token] = Launch(nextInner, uint64(block.timestamp), uint32(tier), false);
        emit Attached(token, tier);
    }

    /// @dev Only the OpenFour creator of a launch from our preset may attach to it.
    function _checkLaunch(address token) private view {
        // Only the creator, preset, raise and quote asset matter here.
        // forge-lint: disable-next-line(unused-return)
        (, address creator, uint256 presetId,,,,,, uint256 raiseAmount, address quoteAsset) = CORE.tokens(token);
        if (creator != msg.sender) revert NotCreator();
        if (presetId != PRESET_ID) revert WrongPreset();
        if (quoteAsset != WBNB) revert WrongQuoteAsset();
        if (raiseAmount < MIN_RAISE) revert RaiseTooSmall();
    }

    function _addRecord(uint256 leaf, uint256 tier) private {
        uint256 index = leafCount;
        if (index == 1 << DEPTH) revert TreeFull();

        uint256 node = leaf;
        uint256 position = index;
        for (uint256 i; i < DEPTH; ++i) {
            if (position & 1 == 0) {
                _filled[i] = node;
                // PoseidonT3, bounded by DEPTH.
                // forge-lint: disable-next-line(calls-loop)
                node = PoseidonT3.hash([node, _zeros[i]]);
            } else {
                // PoseidonT3, bounded by DEPTH.
                // forge-lint: disable-next-line(calls-loop)
                node = PoseidonT3.hash([_filled[i], node]);
            }
            position >>= 1;
        }

        leafCount = index + 1;
        unusedRecords[tier] += 1;

        uint256 slot = (index + 1) % ROOT_HISTORY;
        uint256 evicted = _rootRing[slot];
        if (evicted != 0) _isRecentRoot[evicted] = false;
        _rootRing[slot] = node;
        _isRecentRoot[node] = true;
        root = node;

        // The only earlier calls are to PoseidonT3.
        // forge-lint: disable-next-line(reentrancy-events)
        emit RecordAdded(index, leaf, tier);
    }
}
