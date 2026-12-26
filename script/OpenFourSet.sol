// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {OpenFourTypes} from "../contracts/openfour/libraries/OpenFourTypes.sol";
import {IOpenFourRegistryAdmin} from "./TopengDeployer.sol";

/// @dev Field for field, because the types make up the selector of `setFeeConfig`.
struct FeeConfig {
    uint16 protocolFeeBps;
    uint16 developerFeePoolBps;
    uint16 maxProtocolDevFeeBps;
    uint16 maxTaxBps;
    uint8 maxTaxTiers;
    uint256 partnerProtocolShareBps;
    uint256 placeholder2;
    uint256 placeholder3;
    uint256 placeholder4;
    uint256 placeholder5;
    uint256 placeholder6;
}

struct ModuleRecord {
    address beacon;
    uint8 kind;
    OpenFourTypes.ModuleMetadata metadata;
    bool active;
}

interface IRegistrySetup is IOpenFourRegistryAdmin {
    function initialize() external;
    function getModule(bytes32 moduleKey) external view returns (ModuleRecord memory);
    function getModuleImplementation(bytes32 moduleKey) external view returns (address);
    function setOpenFourCore(address core) external;
    function setCreateDeployer(address deployer) external;
}

interface IFeeRouterSetup {
    function initialize(address registry, address treasury) external;
    function setCore(address core) external;
    function feeConfig() external view returns (FeeConfig memory);
    function setFeeConfig(FeeConfig calldata config) external;
}

interface ICreateDeployerSetup {
    function initialize(address registry) external;
    function setCore(address core) external;
}

interface ICoreSetup {
    function initialize(address registry, address feeRouter, address wrappedNative, address signer) external;
    function wrappedNative() external view returns (address);
}

/// @notice A new OpenFour proxy set that the caller owns. It is not OpenFour's own deployment.
/// @dev Same steps as openfour-docs `developer/fork-deploy`, reduced to what the bonding preset needs:
///      new proxies, new module beacons, and OpenFour's published implementations behind them.
abstract contract OpenFourSet {
    /// @dev OpenFour's public set on BSC testnet. It is only read.
    IRegistrySetup internal constant SOURCE_REGISTRY = IRegistrySetup(0xE5014c0616e528B0ABF7CC120A58032c1FbE7060);
    address internal constant SOURCE_FEE_ROUTER = 0x5BEA99298A6E731897ef2516EafC1f0289e0cc87;
    address internal constant SOURCE_CORE = 0xd6DAC7815A3B007822E0829bcDB3f193041285Db;
    address internal constant SOURCE_CREATE_DEPLOYER = 0x8B67c37f17856B13Ff86A33Cc5386bC0A589D37B;

    struct Implementations {
        address registry;
        address feeRouter;
        address core;
        address createDeployer;
    }

    struct Set {
        IRegistrySetup registry;
        address feeRouter;
        address core;
        address createDeployer;
    }

    function _deploySet(Implementations memory from, OpenFourTypes.Preset memory preset, address owner)
        internal
        returns (Set memory set)
    {
        set.registry = IRegistrySetup(_proxy(from.registry, abi.encodeCall(IRegistrySetup.initialize, ())));
        address registry = address(set.registry);
        set.feeRouter = _proxy(from.feeRouter, abi.encodeCall(IFeeRouterSetup.initialize, (registry, owner)));
        set.createDeployer = _proxy(from.createDeployer, abi.encodeCall(ICreateDeployerSetup.initialize, (registry)));
        set.core = _proxy(
            from.core,
            abi.encodeCall(
                ICoreSetup.initialize, (registry, set.feeRouter, ICoreSetup(SOURCE_CORE).wrappedNative(), owner)
            )
        );

        set.registry.setOpenFourCore(set.core);
        set.registry.setCreateDeployer(set.createDeployer);
        IFeeRouterSetup(set.feeRouter).setCore(set.core);
        ICreateDeployerSetup(set.createDeployer).setCore(set.core);
        IFeeRouterSetup(set.feeRouter).setFeeConfig(IFeeRouterSetup(SOURCE_FEE_ROUTER).feeConfig());

        _copyModule(set.registry, preset.tokenModuleId, owner);
        _copyModule(set.registry, preset.vaultModuleId, owner);
        _copyModule(set.registry, preset.curveModuleId, owner);
        _copyModule(set.registry, preset.migrateModuleId, owner);
    }

    function _copyModule(IRegistrySetup registry, bytes32 key, address author) private {
        ModuleRecord memory source = SOURCE_REGISTRY.getModule(key);
        source.metadata.author = author;
        registry.upsertModule(
            key, SOURCE_REGISTRY.getModuleImplementation(key), source.kind, source.metadata, source.active
        );
    }

    function _proxy(address implementation, bytes memory init) private returns (address) {
        return address(new ERC1967Proxy(implementation, init));
    }
}
