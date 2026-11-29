// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, console2} from "forge-std/Test.sol";
import {RugtellExecutor} from "../../src/core/RugtellExecutor.sol";
import {IPonsCurve} from "../../src/interfaces/IPonsCurve.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Sells REAL Pons V2 tokens through the REAL curve and the REAL Uniswap V4 pool on a fork of
///         Robinhood Chain mainnet. No real funds move. Run: `make fork-test`.
/// @dev Tokens picked on 2026-11-28. If a token's state changes (e.g. it graduates), the test skips itself.
contract RobinhoodForkTest is Test {
    address constant CALLBACK_PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585;
    address constant PONS_FACTORY = 0x7eD598BcEf8bd9Edd8C97A195C6d13f40801EC7e;
    address constant POOL_MANAGER = 0x8366a39CC670B4001A1121B8F6A443A643e40951;
    address constant MEME_HOOK = 0xE5e702641Ea86F4ae6cC3cDaeD2B886f976Be044;

    // still on the bonding curve
    address constant CURVE_TOKEN = 0xD9902f39FDAB33fc237156F2e5e48D2799Fa7fEA;
    address constant CURVE_OF_CURVE_TOKEN = 0x30699669098850963f20B1cfd30dcb8Bd3bB0CEF;
    // graduated to Uniswap V4
    address constant V4_TOKEN = 0xa5AFa0ff71aE4646A348C5C62E4F6668d9fD3A16;
    address constant CURVE_OF_V4_TOKEN = 0x1cE975a992a5541a4Aa80a0566F0C4AB845cAc91;

    address rvm = makeAddr("rugtellReactive");
    address user = makeAddr("user");
    RugtellExecutor ex;

    function setUp() public {
        vm.createSelectFork(vm.envOr("ROBINHOOD_RPC", string("https://rpc.mainnet.chain.robinhood.com")));
        ex = new RugtellExecutor(IPayable(payable(CALLBACK_PROXY)), rvm, PONS_FACTORY, POOL_MANAGER, MEME_HOOK);
    }

    function _exitOne(address token) internal {
        address[] memory users = new address[](1);
        users[0] = user;
        vm.prank(CALLBACK_PROXY);
        ex.exit(rvm, token, users, 1, 0xfeed);
    }

    function _watch(address token, address curve, uint256 amount) internal {
        deal(token, user, amount);
        vm.startPrank(user);
        IERC20(token).approve(address(ex), type(uint256).max);
        ex.createWatch(token, curve, 100, 0, new address[](0));
        vm.stopPrank();
    }

    function test_fork_curveExit_realPonsCurve() public {
        if (IPonsCurve(CURVE_OF_CURVE_TOKEN).graduated()) return; // state changed since picking; skip
        uint256 amount = 1_000_000e18; // 0.1% of supply
        _watch(CURVE_TOKEN, CURVE_OF_CURVE_TOKEN, amount);

        uint256 ethBefore = user.balance;
        uint256 g = gasleft();
        _exitOne(CURVE_TOKEN);
        uint256 gasUsed = g - gasleft();

        uint256 got = user.balance - ethBefore;
        console2.log("curve exit: ETH out (wei)", got);
        console2.log("curve exit: gas used", gasUsed);
        assertEq(IERC20(CURVE_TOKEN).balanceOf(user), 0, "all tokens sold");
        assertGt(got, 0, "user received ETH");
        assertEq(IERC20(CURVE_TOKEN).balanceOf(address(ex)), 0, "executor kept nothing");
        assertEq(address(ex).balance, 0);
    }

    function test_fork_v4Exit_realUniswapV4Pool() public {
        assertTrue(IPonsCurve(CURVE_OF_V4_TOKEN).graduated(), "token should be graduated");
        uint256 amount = 1_000_000e18;
        _watch(V4_TOKEN, CURVE_OF_V4_TOKEN, amount);

        uint256 ethBefore = user.balance;
        uint256 g = gasleft();
        _exitOne(V4_TOKEN);
        uint256 gasUsed = g - gasleft();

        uint256 got = user.balance - ethBefore;
        console2.log("v4 exit: ETH out (wei)", got);
        console2.log("v4 exit: gas used", gasUsed);
        assertEq(IERC20(V4_TOKEN).balanceOf(user), 0, "all tokens sold");
        assertGt(got, 0, "user received ETH");
        assertEq(IERC20(V4_TOKEN).balanceOf(address(ex)), 0, "executor kept nothing");
        assertEq(address(ex).balance, 0);
    }

    // ── batch gas: N users in ONE callback under the Omni-safe 1M gas limit ─────

    function _batchUnder1M(address token, address curve, uint256 n) internal returns (uint256 gasUsed) {
        address[] memory users = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            users[i] = makeAddr(string.concat("batchUser", vm.toString(i)));
            deal(token, users[i], 1_000_000e18);
            vm.startPrank(users[i]);
            IERC20(token).approve(address(ex), type(uint256).max);
            ex.createWatch(token, curve, 100, 0, new address[](0));
            vm.stopPrank();
        }
        vm.prank(CALLBACK_PROXY);
        uint256 g = gasleft();
        (bool ok,) = address(ex).call{gas: 1_000_000}(
            abi.encodeCall(RugtellExecutor.exit, (rvm, token, users, uint8(1), uint256(0xfeed)))
        );
        gasUsed = g - gasleft();
        assertTrue(ok, "batch exit reverted under 1M gas");
        for (uint256 i = 0; i < n; i++) {
            assertEq(IERC20(token).balanceOf(users[i]), 0, "every user in the batch sold");
            assertGt(users[i].balance, 0, "every user got ETH");
        }
    }

    function test_fork_batchGas_curve() public {
        if (IPonsCurve(CURVE_OF_CURVE_TOKEN).graduated()) return;
        for (uint256 n = 1; n <= 4; n++) {
            uint256 snap = vm.snapshotState();
            console2.log("curve batch users / gas", n, _batchUnder1M(CURVE_TOKEN, CURVE_OF_CURVE_TOKEN, n));
            vm.revertToState(snap);
        }
    }

    function test_fork_batchGas_v4() public {
        for (uint256 n = 1; n <= 4; n++) {
            uint256 snap = vm.snapshotState();
            console2.log("v4 batch users / gas", n, _batchUnder1M(V4_TOKEN, CURVE_OF_V4_TOKEN, n));
            vm.revertToState(snap);
        }
    }

    function test_fork_createWatch_rejectsFakeCurve() public {
        vm.expectRevert(RugtellExecutor.BadCurve.selector);
        ex.createWatch(V4_TOKEN, CURVE_OF_CURVE_TOKEN, 100, 0, new address[](0));
    }
}
