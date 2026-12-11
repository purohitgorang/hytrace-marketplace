// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./GreenHydrogenCredit.sol";

/**
 * @title GHCMarketplace
 * @notice Atomic escrow marketplace for verified GreenHydrogenCredit (ERC-721) tokens.
 *         Prevents ERC721InsufficientApproval errors and enforces ETH settlement on transfer.
 */
contract GHCMarketplace is ReentrancyGuard {
    struct Listing {
        address seller;
        uint256 priceWei;
        bool active;
    }

    GreenHydrogenCredit public immutable creditContract;
    mapping(uint256 => Listing) public listings;

    event CreditListed(uint256 indexed tokenId, address indexed seller, uint256 priceWei);
    event ListingCancelled(uint256 indexed tokenId, address indexed seller);
    event CreditSold(
        uint256 indexed tokenId,
        address indexed seller,
        address indexed buyer,
        uint256 priceWei
    );

    error ZeroPrice();
    error NotTokenOwner();
    error MarketplaceNotApproved();
    error CannotListRetiredCredit();
    error ListingNotActive();
    error NotListingSeller();
    error IncorrectPaymentAmount(uint256 expected, uint256 actual);
    error SellerChangedSinceListing();
    error BuyerCannotBeSeller();
    error EthTransferFailed();

    constructor(address _creditContract) {
        creditContract = GreenHydrogenCredit(_creditContract);
    }

    function listCredit(uint256 tokenId, uint256 priceWei) external {
        if (priceWei == 0) revert ZeroPrice();
        if (creditContract.ownerOf(tokenId) != msg.sender) revert NotTokenOwner();

        GreenHydrogenCredit.CreditDetails memory details = creditContract.creditDetails(tokenId);
        if (details.isRetired) revert CannotListRetiredCredit();

        bool isApproved = creditContract.getApproved(tokenId) == address(this) ||
            creditContract.isApprovedForAll(msg.sender, address(this));
        if (!isApproved) revert MarketplaceNotApproved();

        listings[tokenId] = Listing({
            seller: msg.sender,
            priceWei: priceWei,
            active: true
        });

        emit CreditListed(tokenId, msg.sender, priceWei);
    }

    function cancelListing(uint256 tokenId) external {
        Listing storage listing = listings[tokenId];
        if (!listing.active) revert ListingNotActive();
        if (listing.seller != msg.sender) revert NotListingSeller();

        listing.active = false;
        emit ListingCancelled(tokenId, msg.sender);
    }

    function buyCredit(uint256 tokenId) external payable nonReentrant {
        Listing memory listing = listings[tokenId];
        if (!listing.active) revert ListingNotActive();
        if (msg.value != listing.priceWei) revert IncorrectPaymentAmount(listing.priceWei, msg.value);
        if (msg.sender == listing.seller) revert BuyerCannotBeSeller();
        if (creditContract.ownerOf(tokenId) != listing.seller) revert SellerChangedSinceListing();

        GreenHydrogenCredit.CreditDetails memory details = creditContract.creditDetails(tokenId);
        if (details.isRetired) revert CannotListRetiredCredit();

        // Checks-Effects-Interactions: clear listing before external token/ETH transfers
        listings[tokenId].active = false;

        creditContract.safeTransferFrom(listing.seller, msg.sender, tokenId);

        (bool sent, ) = payable(listing.seller).call{value: msg.value}("");
        if (!sent) revert EthTransferFailed();

        emit CreditSold(tokenId, listing.seller, msg.sender, msg.value);
    }
}
