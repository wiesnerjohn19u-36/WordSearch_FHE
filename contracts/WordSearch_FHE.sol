pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract WordSearchFHE is SepoliaConfig {
    using FHE for euint32;
    using FHE for ebool;

    error NotOwner();
    error NotProvider();
    error Paused();
    error CooldownActive();
    error BatchClosed();
    error InvalidCoordinates();
    error WordNotFound();
    error ReplayDetected();
    error StateMismatch();
    error InvalidProof();
    error AlreadyInitialized();
    error NotInitialized();
    error InvalidParameter();

    address public owner;
    mapping(address => bool) public isProvider;
    bool public paused;
    uint256 public cooldownSeconds;
    mapping(address => uint256) public lastSubmissionTime;
    mapping(address => uint256) public lastDecryptionRequestTime;

    struct Batch {
        bool isOpen;
        uint256 createdAt;
        uint256 closedAt;
        euint32 encryptedWordCount;
        mapping(uint256 => euint32) encryptedWordIds; // wordId -> encryptedWordId
        mapping(uint256 => euint32) encryptedWordLengths; // wordId -> encryptedWordLength
        mapping(uint256 => mapping(uint256) => euint32) encryptedWordLetters; // wordId -> letterIndex -> encryptedLetter
    }
    mapping(uint256 => Batch) public batches;
    uint256 public currentBatchId;

    struct DecryptionContext {
        uint256 batchId;
        uint256 wordId;
        uint256 playerSubmissionWordId;
        bytes32 stateHash;
        bool processed;
    }
    mapping(uint256 => DecryptionContext) public decryptionContexts;

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ProviderAdded(address indexed provider);
    event ProviderRemoved(address indexed provider);
    event PauseToggled(bool indexed paused);
    event CooldownSecondsSet(uint256 indexed oldCooldown, uint256 indexed newCooldown);
    event BatchOpened(uint256 indexed batchId);
    event BatchClosed(uint256 indexed batchId);
    event WordListSubmitted(uint256 indexed batchId, uint256 wordId, address indexed provider);
    event WordFoundSubmitted(uint256 indexed batchId, uint256 wordId, uint256 playerSubmissionWordId, address indexed player, uint256 requestId);
    event DecryptionRequested(uint256 indexed requestId, uint256 batchId, uint256 wordId, uint256 playerSubmissionWordId);
    event DecryptionCompleted(uint256 indexed requestId, uint256 batchId, uint256 wordId, uint256 playerSubmissionWordId, bool isCorrect);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier onlyProvider() {
        if (!isProvider[msg.sender]) revert NotProvider();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert Paused();
        _;
    }

    modifier checkSubmissionCooldown() {
        if (block.timestamp < lastSubmissionTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        lastSubmissionTime[msg.sender] = block.timestamp;
        _;
    }

    modifier checkDecryptionCooldown() {
        if (block.timestamp < lastDecryptionRequestTime[msg.sender] + cooldownSeconds) {
            revert CooldownActive();
        }
        lastDecryptionRequestTime[msg.sender] = block.timestamp;
        _;
    }

    constructor() {
        owner = msg.sender;
        isProvider[owner] = true;
        cooldownSeconds = 30; // Default cooldown
        currentBatchId = 1; // Start with batch 1
    }

    function transferOwnership(address newOwner) external onlyOwner {
        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }

    function addProvider(address provider) external onlyOwner {
        isProvider[provider] = true;
        emit ProviderAdded(provider);
    }

    function removeProvider(address provider) external onlyOwner {
        delete isProvider[provider];
        emit ProviderRemoved(provider);
    }

    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
        emit PauseToggled(_paused);
    }

    function setCooldownSeconds(uint256 _cooldownSeconds) external onlyOwner {
        if (_cooldownSeconds == 0) revert InvalidParameter();
        uint256 oldCooldown = cooldownSeconds;
        cooldownSeconds = _cooldownSeconds;
        emit CooldownSecondsSet(oldCooldown, _cooldownSeconds);
    }

    function openBatch() external onlyProvider whenNotPaused {
        currentBatchId++;
        Batch storage batch = batches[currentBatchId];
        batch.isOpen = true;
        batch.createdAt = block.timestamp;
        batch.encryptedWordCount = euint32(0).init();
        emit BatchOpened(currentBatchId);
    }

    function closeBatch() external onlyProvider whenNotPaused {
        Batch storage batch = batches[currentBatchId];
        if (!batch.isOpen) revert BatchClosed();
        batch.isOpen = false;
        batch.closedAt = block.timestamp;
        emit BatchClosed(currentBatchId);
    }

    function submitEncryptedWord(
        euint32 encryptedWordId,
        euint32 encryptedWordLength,
        euint32[] calldata encryptedLetters // Array of encrypted letters for the word
    ) external onlyProvider whenNotPaused {
        Batch storage batch = batches[currentBatchId];
        if (!batch.isOpen) revert BatchClosed();
        _initIfNeeded(encryptedWordId);
        _initIfNeeded(encryptedWordLength);

        uint256 wordId = batch.encryptedWordCount.toUint32();
        batch.encryptedWordIds[wordId] = encryptedWordId;
        batch.encryptedWordLengths[wordId] = encryptedWordLength;

        for (uint256 i = 0; i < encryptedLetters.length; i++) {
            _initIfNeeded(encryptedLetters[i]);
            batch.encryptedWordLetters[wordId][i] = encryptedLetters[i];
        }
        batch.encryptedWordCount = batch.encryptedWordCount.add(euint32(1).init());

        emit WordListSubmitted(currentBatchId, wordId, msg.sender);
    }

    function submitFoundWord(uint256 wordId, uint256 playerSubmissionWordId)
        external
        whenNotPaused
        checkSubmissionCooldown
    {
        Batch storage batch = batches[currentBatchId];
        if (wordId >= batch.encryptedWordCount.toUint32()) revert WordNotFound();

        euint32 encryptedWordId = batch.encryptedWordIds[wordId];
        euint32 encryptedPlayerSubmissionWordId = euint32(playerSubmissionWordId).init();
        ebool isCorrect = encryptedWordId.eq(encryptedPlayerSubmissionWordId);

        bytes32[] memory cts = new bytes32[](1);
        cts[0] = isCorrect.toBytes32();

        bytes32 stateHash = _hashCiphertexts(cts);
        uint256 requestId = FHE.requestDecryption(cts, this.myCallback.selector);

        decryptionContexts[requestId] = DecryptionContext({
            batchId: currentBatchId,
            wordId: wordId,
            playerSubmissionWordId: playerSubmissionWordId,
            stateHash: stateHash,
            processed: false
        });

        emit WordFoundSubmitted(currentBatchId, wordId, playerSubmissionWordId, msg.sender, requestId);
        emit DecryptionRequested(requestId, currentBatchId, wordId, playerSubmissionWordId);
    }

    function myCallback(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        if (decryptionContexts[requestId].processed) revert ReplayDetected();

        DecryptionContext storage ctx = decryptionContexts[requestId];
        bytes32[] memory currentCts = new bytes32[](1);
        // Rebuild ciphertexts: the 'isCorrect' ebool
        euint32 encryptedWordId = batches[ctx.batchId].encryptedWordIds[ctx.wordId];
        euint32 encryptedPlayerSubmissionWordId = euint32(ctx.playerSubmissionWordId).init();
        ebool isCorrect = encryptedWordId.eq(encryptedPlayerSubmissionWordId);
        currentCts[0] = isCorrect.toBytes32();

        bytes32 currentStateHash = _hashCiphertexts(currentCts);
        if (currentStateHash != ctx.stateHash) revert StateMismatch();

        if (!FHE.checkSignatures(requestId, cleartexts, proof)) revert InvalidProof();

        // Decode cleartexts
        bool isCorrectCleartext = abi.decode(cleartexts, (bool));

        ctx.processed = true;
        emit DecryptionCompleted(requestId, ctx.batchId, ctx.wordId, ctx.playerSubmissionWordId, isCorrectCleartext);
    }

    function _hashCiphertexts(bytes32[] memory cts) internal pure returns (bytes32) {
        return keccak256(abi.encode(cts, address(this)));
    }

    function _initIfNeeded(euint32 v) internal {
        if (!v.isInitialized()) revert NotInitialized();
    }

    // Example: _requireInitialized could be used if a function strictly needs an initialized ciphertext
    // function _requireInitialized(euint32 v) internal pure {
    //     if (!v.isInitialized()) revert NotInitialized();
    // }
}