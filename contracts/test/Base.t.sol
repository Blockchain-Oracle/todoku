// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

import {TodokuEscrow} from "../src/TodokuEscrow.sol";
import {MockQUSDC, MockRouter} from "./mocks/Mocks.sol";

/// @notice Shared setup: an escrow wired to a mock QUSDC and a mock QIEDEX router.
abstract contract EscrowBase is Test {
    TodokuEscrow internal escrow;
    MockQUSDC internal qusdc;
    MockRouter internal router;

    address internal admin = makeAddr("admin");
    address internal operator = makeAddr("operator");
    address internal pauser = makeAddr("pauser");
    address internal treasury = makeAddr("treasury");
    address internal payer = makeAddr("payer");
    address internal funder = makeAddr("funder");
    address internal wqie = makeAddr("wqie");

    uint256 internal signerKey = 0xA11CE;
    address internal signer;

    uint256 internal constant ONE = 1e6; // 1 QUSDC
    uint256 internal constant RECLAIM = 24 hours;
    uint256 internal constant WEI_PER_UNIT = 6e12; // ≈ 6 QIE per QUSDC

    function setUp() public virtual {
        signer = vm.addr(signerKey);
        qusdc = new MockQUSDC();
        router = new MockRouter(qusdc, WEI_PER_UNIT);
        escrow = new TodokuEscrow(
            TodokuEscrow.Config({
                admin: admin,
                adminTransferDelay: 1 days,
                operator: operator,
                pauser: pauser,
                treasury: treasury,
                quoteSigner: signer,
                qusdc: address(qusdc),
                router: address(router),
                wqie: wqie,
                reclaimDelay: RECLAIM,
                maxOrder: 100 * ONE,
                maxPayTotal: 2_000 * ONE,
                maxPotBalance: 5_000 * ONE,
                maxLines: 20
            })
        );
        vm.label(address(escrow), "escrow");
        vm.label(address(qusdc), "qusdc");
        vm.label(address(router), "router");
    }

    // ── Helpers ──────────────────────────────────────────────────────────────────────────────────

    function _quote(address who, bytes32 id, uint256 amount) internal view returns (TodokuEscrow.Quote memory q) {
        bytes32[] memory ids = new bytes32[](1);
        ids[0] = id;
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = amount;
        q = TodokuEscrow.Quote({payer: who, orderIds: ids, amounts: amounts, expiry: block.timestamp + 60});
    }

    function _sign(TodokuEscrow.Quote memory q) internal view returns (bytes memory) {
        return _signDigest(escrow.quoteDigest(q));
    }

    function _signPot(TodokuEscrow.PotQuote memory pq) internal view returns (bytes memory) {
        return _signDigest(escrow.potQuoteDigest(pq));
    }

    function _signDigest(bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, digest);
        return abi.encodePacked(r, s, v);
    }

    function _payQusdc(address who, bytes32 id, uint256 amount) internal {
        qusdc.mint(who, amount);
        vm.startPrank(who);
        qusdc.approve(address(escrow), amount);
        TodokuEscrow.Quote memory q = _quote(who, id, amount);
        escrow.payWithQUSDC(q, _sign(q));
        vm.stopPrank();
    }

    function _status(bytes32 id) internal view returns (TodokuEscrow.Status) {
        return escrow.getOrder(id).status;
    }
}
