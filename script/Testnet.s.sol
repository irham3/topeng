// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script} from "forge-std/Script.sol";
import {OpenFourTypes} from "../contracts/openfour/libraries/OpenFourTypes.sol";
import {ICoreSetup, OpenFourSet} from "./OpenFourSet.sol";
import {TopengDeployer} from "./TopengDeployer.sol";

/// @notice Our own OpenFour set plus Topeng, from one key. `npm run testnet` calls it.
/// @dev Env: DEPLOYER_PRIVATE_KEY, MIN_RAISE, OUT.
contract Testnet is Script, OpenFourSet, TopengDeployer {
    bytes32 private constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    function run() external {
        uint256 key = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address owner = vm.addr(key);
        uint256 startBlock = block.number;
        Settings memory settings = Settings({
            registry: address(0),
            core: address(0),
            wbnb: ICoreSetup(SOURCE_CORE).wrappedNative(),
            minRaise: vm.envUint("MIN_RAISE"),
            minSet: 3,
            settleDeadline: 7 days,
            creatorLock: 3 days
        });
        OpenFourTypes.Preset memory bonding = SOURCE_REGISTRY.getPreset(BONDING_PRESET_ID);
        Implementations memory from = Implementations({
            registry: _implementation(address(SOURCE_REGISTRY)),
            feeRouter: _implementation(SOURCE_FEE_ROUTER),
            core: _implementation(SOURCE_CORE),
            createDeployer: _implementation(SOURCE_CREATE_DEPLOYER)
        });

        vm.startBroadcast(key);
        Set memory set = _deploySet(from, bonding, owner);
        settings.registry = address(set.registry);
        settings.core = set.core;
        Deployment memory topeng = _deployTopeng(settings, bonding, owner);
        vm.stopBroadcast();

        string memory out = "testnet";
        vm.serializeUint(out, "startBlock", startBlock);
        vm.serializeAddress(out, "wbnb", settings.wbnb);
        vm.serializeUint(out, "presetId", TOPENG_PRESET_ID);
        vm.serializeUint(out, "minSet", settings.minSet);
        vm.serializeAddress(out, "registry", settings.registry);
        vm.serializeAddress(out, "feeRouter", set.feeRouter);
        vm.serializeAddress(out, "createDeployer", set.createDeployer);
        vm.serializeAddress(out, "core", set.core);
        vm.serializeAddress(out, "verifier", address(topeng.verifier));
        vm.serializeAddress(out, "records", address(topeng.records));
        vm.serializeAddress(out, "tradeModule", address(topeng.tradeModule));
        string memory json = vm.serializeAddress(out, "tokenImplementation", address(topeng.tokenImpl));
        vm.writeJson(json, vm.envString("OUT"));
    }

    function _implementation(address proxy) private view returns (address) {
        // The slot holds a left-padded address.
        // forge-lint: disable-next-line(unsafe-typecast)
        return address(uint160(uint256(vm.load(proxy, IMPLEMENTATION_SLOT))));
    }
}
