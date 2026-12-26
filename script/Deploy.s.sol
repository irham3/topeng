// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script} from "forge-std/Script.sol";
import {OpenFourTypes} from "../contracts/openfour/libraries/OpenFourTypes.sol";
import {IOpenFourRegistryAdmin, TopengDeployer} from "./TopengDeployer.sol";

/// @notice Adds the Topeng preset to an OpenFour set. The broadcaster must own its Registry.
/// @dev Env: OPENFOUR_REGISTRY, OPENFOUR_CORE, WBNB, MIN_RAISE, MIN_SET, SETTLE_DEADLINE,
///      CREATOR_LOCK, OUT (path of the JSON the web app reads), PUBLIC_RPC.
contract Deploy is Script, TopengDeployer {
    function run() external {
        Settings memory s = Settings({
            registry: vm.envAddress("OPENFOUR_REGISTRY"),
            core: vm.envAddress("OPENFOUR_CORE"),
            wbnb: vm.envOr("WBNB", address(0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd)),
            minRaise: vm.envOr("MIN_RAISE", uint256(1 ether)),
            minSet: vm.envOr("MIN_SET", uint256(3)),
            settleDeadline: vm.envOr("SETTLE_DEADLINE", uint256(7 days)),
            creatorLock: vm.envOr("CREATOR_LOCK", uint256(3 days))
        });
        uint256 startBlock = block.number;
        OpenFourTypes.Preset memory bonding = IOpenFourRegistryAdmin(s.registry).getPreset(BONDING_PRESET_ID);

        vm.startBroadcast();
        (, address author,) = vm.readCallers();
        Deployment memory d = _deployTopeng(s, bonding, author);
        vm.stopBroadcast();

        string memory out = "deployment";
        vm.serializeUint(out, "chainId", block.chainid);
        vm.serializeString(out, "rpcUrl", vm.envString("PUBLIC_RPC"));
        vm.serializeAddress(out, "core", s.core);
        vm.serializeAddress(out, "wbnb", s.wbnb);
        vm.serializeAddress(out, "records", address(d.records));
        vm.serializeUint(out, "presetId", TOPENG_PRESET_ID);
        vm.serializeUint(out, "minRaise", s.minRaise);
        vm.serializeUint(out, "minSet", s.minSet);
        string memory json = vm.serializeUint(out, "startBlock", startBlock);
        vm.writeJson(json, vm.envString("OUT"));
    }
}
