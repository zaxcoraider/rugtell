// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {RugtellEvents as E} from "../libraries/RugtellEvents.sol";

/// ─────────────────────────────────────────────────────────────────────────────────────────────
///  TESTNET REHEARSAL ONLY. A tiny stand-in for the Pons V2 launchpad so the full Rugtell loop
///  can be rehearsed on Base Sepolia. It emits the SAME topics as the real Pons V2 contracts on
///  Robinhood Chain (TokenLaunched, SnipeTaxExempted, ERC-20 Transfer into the curve), so the
///  RugtellReactive contract runs unchanged.
/// ─────────────────────────────────────────────────────────────────────────────────────────────

contract RehearsalToken is ERC20 {
    constructor(string memory sym, address curve) ERC20(string.concat("RUGTELL REHEARSAL ", sym), sym) {
        _mint(curve, 1e27); // Pons V2: fixed 1,000,000,000 × 1e18 supply, all on the curve
    }
}

/// @notice Fixed-price "bonding curve" with the Pons V2 views and `sell()` signature.
contract RehearsalCurve {
    address public immutable token;
    address public immutable factory;
    address public immutable deployer;
    uint256 public immutable price; // wei of ETH per 1e18 tokens
    bool public constant graduated = false;
    bool public constant isNativeQuote = true;
    mapping(address => bool) public snipeTaxExempt;

    event CurveBuy(address indexed buyer, uint256 ethIn, uint256 tokensOut);
    event CurveSell(address indexed seller, uint256 tokensIn, uint256 ethOut);

    constructor(string memory sym, address creator, address[] memory exempt, uint256 price_) {
        factory = msg.sender;
        deployer = creator;
        price = price_;
        token = address(new RehearsalToken(sym, address(this)));
        _exempt(creator);
        for (uint256 i = 0; i < exempt.length; i++) {
            _exempt(exempt[i]);
        }
    }

    function _exempt(address w) internal {
        snipeTaxExempt[w] = true;
        uint256 t0 = E.PONS_SNIPE_TAX_EXEMPTED;
        assembly ("memory-safe") {
            log2(0, 0, t0, w) // SnipeTaxExempted(address indexed wallet) — exact Pons V2 topic0
        }
    }

    function buy(address recipient) external payable returns (uint256 out) {
        out = (msg.value * 1e18) / price;
        IERC20(token).transfer(recipient, out);
        emit CurveBuy(recipient, msg.value, out);
    }

    function sell(uint256 tokensIn, uint256 minQuoteOut, address recipient) external {
        IERC20(token).transferFrom(msg.sender, address(this), tokensIn); // Transfer(seller → curve)
        uint256 out = (tokensIn * price) / 1e18;
        require(out >= minQuoteOut, "slippage");
        emit CurveSell(msg.sender, tokensIn, out);
        (bool ok,) = recipient.call{value: out}("");
        require(ok, "eth send");
    }
}

/// @notice Factory that emits Pons V2's `TokenLaunched(token, curve, creator)` topics.
contract RehearsalPonsFactory {
    function launch(string calldata sym, address creator, address[] calldata exempt, uint256 price)
        external
        returns (address token, address curve)
    {
        curve = address(new RehearsalCurve(sym, creator, exempt, price));
        token = RehearsalCurve(curve).token();
        uint256 t0 = E.PONS_TOKEN_LAUNCHED;
        assembly ("memory-safe") {
            log4(0, 0, t0, token, curve, creator) // exact Pons V2 topic0; topic3 = creator
        }
    }
}

/// @notice A wallet owned by the rug stage. Lets one testnet account play many insiders.
contract Puppet {
    address public immutable boss;

    constructor() {
        boss = msg.sender;
    }

    receive() external payable {}

    function exec(address to, uint256 value, bytes calldata data) external payable returns (bytes memory r) {
        require(msg.sender == boss, "not boss");
        bool ok;
        (ok, r) = to.call{value: value}(data);
        require(ok, "puppet call failed");
    }
}

/// @notice Stages a rug like the Sep 2026 Robinhood Chain ring: creator exempts its sniper wallets,
///         they buy at launch, then dump in stages (plus one hop to a fresh wallet to test "taint").
contract RugStage {
    uint256 public constant N = 6; // 0 = creator, 1..4 = exempt snipers, 5 = fresh wallet (not exempt)
    address public immutable owner;
    RehearsalPonsFactory public immutable factory;
    Puppet[N] public puppets;
    address public token;
    address public curve;

    constructor(RehearsalPonsFactory factory_) {
        owner = msg.sender;
        factory = factory_;
        for (uint256 i = 0; i < N; i++) {
            puppets[i] = new Puppet();
        }
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    receive() external payable {}

    function puppet(uint256 i) external view returns (address) {
        return address(puppets[i]);
    }

    /// @notice Launch a new token: creator = puppet 0, snipers 1..4 exempt from the snipe tax.
    function launch(string calldata sym, uint256 price) external onlyOwner returns (address, address) {
        address[] memory exempt = new address[](4);
        for (uint256 i = 0; i < 4; i++) {
            exempt[i] = address(puppets[i + 1]);
        }
        (token, curve) = factory.launch(sym, address(puppets[0]), exempt, price);
        return (token, curve);
    }

    /// @notice Insiders 0..4 buy at launch, splitting msg.value evenly.
    function insidersBuy() external payable onlyOwner {
        uint256 each = msg.value / 5;
        for (uint256 i = 0; i < 5; i++) {
            puppets[i].exec{value: each}(curve, each, abi.encodeCall(RehearsalCurve.buy, (address(puppets[i]))));
        }
    }

    /// @notice Puppet `i` sells `bps` of TOTAL supply into the curve. ETH stays in the puppet until `sweep`.
    function dump(uint256 i, uint256 bps) public onlyOwner {
        uint256 amt = (1e27 * bps) / 10_000;
        puppets[i].exec(token, 0, abi.encodeCall(IERC20.approve, (curve, amt)));
        puppets[i].exec(curve, 0, abi.encodeCall(RehearsalCurve.sell, (amt, 0, address(puppets[i]))));
    }

    /// @notice Several insiders sell in one tx (one "stage").
    function dumpMany(uint256[] calldata who, uint256[] calldata bps) external onlyOwner {
        for (uint256 k = 0; k < who.length; k++) {
            dump(who[k], bps[k]);
        }
    }

    /// @notice Puppet `from` moves `bps` of supply to puppet `to` (a hop to a fresh wallet).
    function hop(uint256 from, uint256 to, uint256 bps) external onlyOwner {
        uint256 amt = (1e27 * bps) / 10_000;
        puppets[from].exec(token, 0, abi.encodeCall(IERC20.transfer, (address(puppets[to]), amt)));
    }

    /// @notice Pull all ETH back from the puppets and this contract to the owner (recycle testnet ETH).
    function sweep() external onlyOwner {
        for (uint256 i = 0; i < N; i++) {
            uint256 b = address(puppets[i]).balance;
            if (b > 0) puppets[i].exec(owner, b, "");
        }
        (bool ok,) = owner.call{value: address(this).balance}("");
        require(ok, "sweep");
    }
}
