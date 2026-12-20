// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {IOpenFourTradeModule} from "./openfour/interfaces/IOpenFourTradeModule.sol";
import {IOpenFourModuleSchema} from "./openfour/interfaces/IOpenFourModuleSchema.sol";
import {OpenFourTypes, ParamDescriptor, ModuleEncodeSchema} from "./openfour/libraries/OpenFourTypes.sol";
import {TopengRegistry} from "./TopengRegistry.sol";

/// @title TopengTradeModule
/// @notice No one, the creator included, can buy until the creator has attached a record.
contract TopengTradeModule is Initializable, IOpenFourTradeModule, IOpenFourModuleSchema {
    TopengRegistry public immutable REGISTRY;

    address public boundToken;
    string private _moduleVersion;

    error RecordNotAttached();
    error WrongToken();
    error UnexpectedParams();

    constructor(TopengRegistry registry) {
        REGISTRY = registry;
        _disableInitializers();
    }

    function init(address token, address, bytes calldata params, string calldata moduleVersion_) external initializer {
        if (params.length != 0) revert UnexpectedParams();
        if (token == address(0)) revert WrongToken();
        boundToken = token;
        _moduleVersion = moduleVersion_;
    }

    function evaluate(OpenFourTypes.TradeContext calldata ctx)
        external
        view
        returns (OpenFourTypes.TradeResult memory result)
    {
        if (ctx.token != boundToken) revert WrongToken();
        result.allowed = !ctx.isBuy || REGISTRY.isAttached(ctx.token);
        result.maxAmount = type(uint256).max;
        if (!result.allowed) result.revertData = abi.encodeWithSelector(RecordNotAttached.selector);
    }

    function descriptor() external view returns (bytes8 tagId, string memory tag, string memory version) {
        tag = "module.trade.topeng";
        // OpenFour tag ids are the first 8 bytes of the tag hash.
        // forge-lint: disable-next-line(unsafe-typecast)
        return (bytes8(keccak256(bytes(tag))), tag, _moduleVersion);
    }

    function moduleEncodeSchema() external pure returns (ModuleEncodeSchema memory) {
        return ModuleEncodeSchema("trade", 1, new ParamDescriptor[](0));
    }

    function getInitParams() external pure returns (bytes memory) {
        return "";
    }
}
