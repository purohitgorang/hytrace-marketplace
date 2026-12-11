// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title GreenHydrogenCredit
 * @notice Verifiable ERC-721 Green Hydrogen Credit registry with EIP-712 telemetry
 *         attestations, duplicate-batch replay protection, and permanent retirement.
 */
contract GreenHydrogenCredit is ERC721, ERC721Enumerable, AccessControl, EIP712 {
    bytes32 public constant CERTIFIER_ROLE = keccak256("CERTIFIER_ROLE");

    bytes32 public constant ATTESTATION_TYPEHASH = keccak256(
        "CreditAttestation(address producer,bytes32 facilityIdHash,bytes32 energySourceHash,uint256 mwhProduced,uint256 kgHydrogen,uint256 productionDate,bytes32 batchHash,uint256 deadline)"
    );

    struct CreditDetails {
        address producer;
        string facilityId;
        string energySource;
        uint256 mwhProduced;
        uint256 kgHydrogen;
        uint256 productionDate;
        bytes32 batchHash;
        bool isRetired;
        string retiredByEntity;
        uint256 retiredAt;
    }

    uint256 private _nextTokenId = 1;
    mapping(uint256 => CreditDetails) private _creditDetails;
    mapping(bytes32 => bool) public usedBatchHashes;

    event CreditIssued(
        uint256 indexed tokenId,
        address indexed producer,
        address indexed certifiedBy,
        bytes32 batchHash,
        string facilityId,
        string energySource,
        uint256 mwhProduced,
        uint256 kgHydrogen
    );

    event CreditRetired(
        uint256 indexed tokenId,
        address indexed retiredBy,
        string legalEntityId
    );

    error InvalidProducer();
    error InvalidProductionMetrics();
    error EmptyFacilityId();
    error EmptyLegalEntity();
    error DuplicateBatchAttestation(bytes32 batchHash);
    error AttestationExpired(uint256 deadline);
    error UnauthorizedCertifier(address recovered);
    error CreditAlreadyRetired(uint256 tokenId);
    error UnauthorizedTokenAction(address caller, uint256 tokenId);

    constructor(address initialCertifier)
        ERC721("HyTrace Green Hydrogen Credit", "GHC")
        EIP712("HyTraceGreenHydrogenCredit", "1")
    {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        if (initialCertifier != address(0)) {
            _grantRole(CERTIFIER_ROLE, initialCertifier);
        } else {
            _grantRole(CERTIFIER_ROLE, msg.sender);
        }
    }

    /**
     * @notice Issues a verified GHC token backed by an EIP-712 certifier attestation
     *         (or directly by a CERTIFIER_ROLE signer). Blocks duplicate batchHashes.
     */
    function certifyAndIssueCredit(
        address producer,
        string calldata facilityId,
        string calldata energySource,
        uint256 mwhProduced,
        uint256 kgHydrogen,
        uint256 productionDate,
        bytes32 batchHash,
        uint256 deadline,
        bytes calldata signature
    ) external returns (uint256) {
        if (producer == address(0)) revert InvalidProducer();
        if (mwhProduced == 0 || kgHydrogen == 0) revert InvalidProductionMetrics();
        if (bytes(facilityId).length == 0) revert EmptyFacilityId();
        if (usedBatchHashes[batchHash]) revert DuplicateBatchAttestation(batchHash);

        address certifierSigner = msg.sender;
        if (!hasRole(CERTIFIER_ROLE, msg.sender)) {
            if (block.timestamp > deadline) revert AttestationExpired(deadline);
            bytes32 structHash = keccak256(
                abi.encode(
                    ATTESTATION_TYPEHASH,
                    producer,
                    keccak256(bytes(facilityId)),
                    keccak256(bytes(energySource)),
                    mwhProduced,
                    kgHydrogen,
                    productionDate,
                    batchHash,
                    deadline
                )
            );
            bytes32 digest = _hashTypedDataV4(structHash);
            certifierSigner = ECDSA.recover(digest, signature);
            if (!hasRole(CERTIFIER_ROLE, certifierSigner)) {
                revert UnauthorizedCertifier(certifierSigner);
            }
        }

        usedBatchHashes[batchHash] = true;
        uint256 tokenId = _nextTokenId++;

        _safeMint(producer, tokenId);
        _creditDetails[tokenId] = CreditDetails({
            producer: producer,
            facilityId: facilityId,
            energySource: energySource,
            mwhProduced: mwhProduced,
            kgHydrogen: kgHydrogen,
            productionDate: productionDate,
            batchHash: batchHash,
            isRetired: false,
            retiredByEntity: "",
            retiredAt: 0
        });

        emit CreditIssued(
            tokenId,
            producer,
            certifierSigner,
            batchHash,
            facilityId,
            energySource,
            mwhProduced,
            kgHydrogen
        );
        return tokenId;
    }

    /**
     * @notice Permanently retires a credit against a legal corporate entity.
     *         Once retired, the ERC-721 token is non-transferable on-chain.
     */
    function retireCredit(uint256 tokenId, string calldata legalEntityId) external {
        address owner = ownerOf(tokenId);
        if (!_isAuthorized(owner, _msgSender(), tokenId)) {
            revert UnauthorizedTokenAction(_msgSender(), tokenId);
        }
        if (bytes(legalEntityId).length == 0) revert EmptyLegalEntity();
        CreditDetails storage details = _creditDetails[tokenId];
        if (details.isRetired) revert CreditAlreadyRetired(tokenId);

        details.isRetired = true;
        details.retiredByEntity = legalEntityId;
        details.retiredAt = block.timestamp;

        emit CreditRetired(tokenId, _msgSender(), legalEntityId);
    }

    function creditDetails(uint256 tokenId) external view returns (CreditDetails memory) {
        _requireOwned(tokenId);
        return _creditDetails[tokenId];
    }

    function _update(
        address to,
        uint256 tokenId,
        address auth
    ) internal override(ERC721, ERC721Enumerable) returns (address) {
        address from = _ownerOf(tokenId);
        if (from != address(0) && _creditDetails[tokenId].isRetired) {
            revert CreditAlreadyRetired(tokenId);
        }
        return super._update(to, tokenId, auth);
    }

    function _increaseBalance(
        address account,
        uint128 value
    ) internal override(ERC721, ERC721Enumerable) {
        super._increaseBalance(account, value);
    }

    function supportsInterface(
        bytes4 interfaceId
    ) public view override(ERC721, ERC721Enumerable, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
