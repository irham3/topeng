// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {HonkVerifier} from "../contracts/HonkVerifier.sol";
import {TopengRegistry, ILaunchConfigs, IRecordVerifier} from "../contracts/TopengRegistry.sol";
import {TopengToken} from "../contracts/TopengToken.sol";
import {TopengTradeModule} from "../contracts/TopengTradeModule.sol";
import {OpenFourTypes} from "../contracts/openfour/libraries/OpenFourTypes.sol";

/// @dev The part of OpenFour's Registry a preset owner calls.
interface IOpenFourRegistryAdmin {
    function getPreset(uint256 presetId) external view returns (OpenFourTypes.Preset memory);
    function upsertModule(
        bytes32 moduleKey,
        address implementation,
        uint8 kind,
        OpenFourTypes.ModuleMetadata calldata metadata,
        bool active
    ) external;
    function upsertTokenImpl(bytes32 tokenImplId, address implementation, string calldata version) external;
    function upsertPreset(OpenFourTypes.Preset calldata preset) external;
}

/// @notice Adds the Topeng preset to an OpenFour set whose Registry the caller owns.
abstract contract TopengDeployer {
    /// @dev OpenFour's "Bonding V1" preset; Topeng swaps only its token and trade module.
    uint256 internal constant BONDING_PRESET_ID = 1778027615722;
    uint256 internal constant TOPENG_PRESET_ID = 1797000000001;
    uint8 internal constant TRADE_MODULE_KIND = 3;
    bytes32 internal constant TRADE_MODULE_KEY = keccak256("module.trade.topeng");
    bytes32 internal constant TOKEN_IMPL_KEY = keccak256("token.topeng");

    struct Settings {
        address registry;
        address core;
        address wbnb;
        uint256 minRaise;
        uint256 minSet;
        uint256 settleDeadline;
        uint256 creatorLock;
    }

    struct Deployment {
        TopengRegistry records;
        TopengTradeModule tradeModule;
        TopengToken tokenImpl;
        HonkVerifier verifier;
    }

    /// @param preset OpenFour's bonding preset, read from the Registry that holds it.
    function _deployTopeng(Settings memory s, OpenFourTypes.Preset memory preset, address author)
        internal
        returns (Deployment memory d)
    {
        d.verifier = new HonkVerifier();
        d.records = new TopengRegistry(
            ILaunchConfigs(s.core),
            IRecordVerifier(address(d.verifier)),
            s.wbnb,
            TOPENG_PRESET_ID,
            s.minRaise,
            s.minSet,
            s.settleDeadline
        );
        d.tradeModule = new TopengTradeModule(d.records);
        d.tokenImpl = new TopengToken(s.creatorLock);

        IOpenFourRegistryAdmin registry = IOpenFourRegistryAdmin(s.registry);
        registry.upsertModule(
            TRADE_MODULE_KEY,
            address(d.tradeModule),
            TRADE_MODULE_KIND,
            OpenFourTypes.ModuleMetadata(
                TRADE_MODULE_KEY, "1.0.0", "TRADE_TOPENG", "No buys until the creator attaches a record", author, 0
            ),
            true
        );
        registry.upsertTokenImpl(TOKEN_IMPL_KEY, address(d.tokenImpl), "1.0.0");

        preset.id = TOPENG_PRESET_ID;
        preset.name = "Topeng Bonding";
        preset.description = "Bonding curve with an anonymous creator graduation record";
        preset.tradeModuleId = TRADE_MODULE_KEY;
        preset.tokenImplId = TOKEN_IMPL_KEY;
        preset.author = author;
        registry.upsertPreset(preset);
    }
}
