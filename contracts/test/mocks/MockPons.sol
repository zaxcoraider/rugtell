// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {PoolKey, SwapParams, IUnlockCallback} from "../../src/interfaces/IPoolManagerMinimal.sol";

contract MockToken is ERC20 {
    constructor() ERC20("Mock Meme", "MEME") {}

    function mint(address to, uint256 amt) external {
        _mint(to, amt);
    }
}

/// @notice Pons-like curve: sell() pulls tokens and pays `price` wei of ETH per 1e18 tokens.
contract MockCurve {
    address public token;
    address public factory;
    address public deployer;
    bool public graduated;
    bool public isNativeQuote = true;
    uint256 public price; // wei per 1e18 tokens
    bool public broken;

    constructor(address token_, address factory_, address deployer_, uint256 price_) payable {
        token = token_;
        factory = factory_;
        deployer = deployer_;
        price = price_;
    }

    receive() external payable {}

    function setGraduated(bool g) external {
        graduated = g;
    }

    function setNativeQuote(bool n) external {
        isNativeQuote = n;
    }

    function setPrice(uint256 p) external {
        price = p;
    }

    function setBroken(bool b) external {
        broken = b;
    }

    function sell(uint256 tokensIn, uint256 minQuoteOut, address recipient) external {
        require(!broken, "curve broken");
        IERC20(token).transferFrom(msg.sender, address(this), tokensIn);
        uint256 out = (tokensIn * price) / 1e18;
        require(out >= minQuoteOut, "slippage");
        (bool ok,) = recipient.call{value: out}("");
        require(ok, "eth send");
    }
}

/// @notice Minimal V4 PoolManager stand-in: swap token->ETH at a fixed price, real sync/settle/take flow.
contract MockPoolManager {
    uint256 public price; // wei per 1e18 tokens
    address internal _synced;
    uint256 internal _syncedBal;
    int256 public owedToken; // tokens the locker still owes
    bool internal _unlocked;

    constructor(uint256 price_) payable {
        price = price_;
    }

    receive() external payable {}

    function unlock(bytes calldata data) external returns (bytes memory r) {
        _unlocked = true;
        r = IUnlockCallback(msg.sender).unlockCallback(data);
        require(owedToken == 0, "unsettled");
        _unlocked = false;
    }

    function swap(PoolKey memory key, SwapParams memory p, bytes calldata) external returns (int256) {
        require(_unlocked, "locked");
        require(!p.zeroForOne && p.amountSpecified < 0, "only exact-in token->eth");
        require(key.currency0 == address(0), "eth must be currency0");
        uint256 amountIn = uint256(-p.amountSpecified);
        uint256 out = (amountIn * price) / 1e18;
        owedToken += int256(amountIn);
        int128 a0 = int128(int256(out));
        int128 a1 = -int128(int256(amountIn));
        return (int256(a0) << 128) | int256(uint256(uint128(a1)));
    }

    function sync(address c) external {
        _synced = c;
        _syncedBal = IERC20(c).balanceOf(address(this));
    }

    function settle() external payable returns (uint256 paid) {
        paid = IERC20(_synced).balanceOf(address(this)) - _syncedBal;
        owedToken -= int256(paid);
    }

    function take(address currency, address to, uint256 amount) external {
        require(currency == address(0), "eth only");
        (bool ok,) = to.call{value: amount}("");
        require(ok, "take");
    }
}
