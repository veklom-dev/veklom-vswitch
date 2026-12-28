// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title VNPAnchor
 * @notice Minimal on-chain anchor for UACP v5 / Veklom autonomous run Merkle roots,
 *         IPFS evidence CIDs, and post-quantum attestation metadata (ML-DSA-65 + Ed25519).
 *         Connects to real sealed SHA-256 / SHA3-512 Decision Frame batches from GET /api/pqc/merkle.
 */
contract VNPAnchor {
    struct AnchorRecord {
        bytes32 merkleRoot;
        string ipfsCid;
        string pqcSuite;
        uint256 leafCount;
        uint256 anchoredAt;
        address attester;
    }

    address public immutable owner;
    uint256 public anchorCount;
    mapping(uint256 => AnchorRecord) public anchors;
    mapping(bytes32 => bool) public rootAnchored;

    event RootAnchored(
        uint256 indexed anchorId,
        bytes32 indexed merkleRoot,
        string ipfsCid,
        string pqcSuite,
        uint256 leafCount,
        address indexed attester
    );

    error Unauthorized();
    error InvalidRoot();
    error RootAlreadyAnchored();

    constructor() {
        owner = msg.sender;
    }

    function anchorRoot(
        bytes32 merkleRoot,
        string calldata ipfsCid,
        string calldata pqcSuite,
        uint256 leafCount
    ) external returns (uint256 anchorId) {
        if (msg.sender != owner) revert Unauthorized();
        if (merkleRoot == bytes32(0) || leafCount == 0) revert InvalidRoot();
        if (rootAnchored[merkleRoot]) revert RootAlreadyAnchored();

        anchorId = ++anchorCount;
        rootAnchored[merkleRoot] = true;
        anchors[anchorId] = AnchorRecord({
            merkleRoot: merkleRoot,
            ipfsCid: ipfsCid,
            pqcSuite: pqcSuite,
            leafCount: leafCount,
            anchoredAt: block.timestamp,
            attester: msg.sender
        });

        emit RootAnchored(anchorId, merkleRoot, ipfsCid, pqcSuite, leafCount, msg.sender);
    }
}
