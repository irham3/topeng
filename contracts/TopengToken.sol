// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {OpenFourToken} from "./openfour/token/OpenFourToken.sol";

/// @title TopengToken
/// @notice OpenFour token whose creator wallet cannot move its balance for `LOCK` after creation.
/// @dev This binds the declared creator wallet only. It says nothing about other wallets.
contract TopengToken is OpenFourToken {
    uint256 public immutable LOCK;

    address public creator;
    uint256 public lockedUntil;

    error CreatorLocked(uint256 until);

    constructor(uint256 lock) {
        LOCK = lock;
    }

    function initialize(InitArgs calldata c) external override initializer {
        __OpenFourToken_init(c);
        creator = c.creator;
        lockedUntil = block.timestamp + LOCK;
    }

    function _transfer(address from, address to, uint256 amount) internal override {
        // The lock is days long, so validator drift does not matter.
        // forge-lint: disable-next-line(block-timestamp)
        if (from == creator && block.timestamp < lockedUntil) revert CreatorLocked(lockedUntil);
        super._transfer(from, to, amount);
    }
}
