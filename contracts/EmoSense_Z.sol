pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract EncryptedEmotionProcessor is ZamaEthereumConfig {
    
    struct EncryptedAnalysis {
        euint32 encryptedInput;
        uint256 publicMetadata;
        address creator;
        uint256 timestamp;
        bool isProcessed;
        uint32 decryptedResult;
    }
    
    mapping(string => EncryptedAnalysis) public encryptedAnalyses;
    string[] public analysisIds;
    
    event AnalysisCreated(string indexed analysisId, address indexed creator);
    event AnalysisProcessed(string indexed analysisId, uint32 decryptedResult);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAnalysis(
        string calldata analysisId,
        externalEuint32 encryptedInput,
        bytes calldata inputProof,
        uint256 publicMetadata
    ) external {
        require(bytes(encryptedAnalyses[analysisId].creator).length == 0, "Analysis already exists");
        require(FHE.isInitialized(FHE.fromExternal(encryptedInput, inputProof)), "Invalid encrypted input");
        
        encryptedAnalyses[analysisId] = EncryptedAnalysis({
            encryptedInput: FHE.fromExternal(encryptedInput, inputProof),
            publicMetadata: publicMetadata,
            creator: msg.sender,
            timestamp: block.timestamp,
            isProcessed: false,
            decryptedResult: 0
        });
        
        FHE.allowThis(encryptedAnalyses[analysisId].encryptedInput);
        FHE.makePubliclyDecryptable(encryptedAnalyses[analysisId].encryptedInput);
        
        analysisIds.push(analysisId);
        emit AnalysisCreated(analysisId, msg.sender);
    }
    
    function processAnalysis(
        string calldata analysisId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(encryptedAnalyses[analysisId].creator).length > 0, "Analysis does not exist");
        require(!encryptedAnalyses[analysisId].isProcessed, "Analysis already processed");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(encryptedAnalyses[analysisId].encryptedInput);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        encryptedAnalyses[analysisId].decryptedResult = decodedValue;
        encryptedAnalyses[analysisId].isProcessed = true;
        
        emit AnalysisProcessed(analysisId, decodedValue);
    }
    
    function getEncryptedInput(string calldata analysisId) external view returns (euint32) {
        require(bytes(encryptedAnalyses[analysisId].creator).length > 0, "Analysis does not exist");
        return encryptedAnalyses[analysisId].encryptedInput;
    }
    
    function getAnalysisData(string calldata analysisId) external view returns (
        uint256 publicMetadata,
        address creator,
        uint256 timestamp,
        bool isProcessed,
        uint32 decryptedResult
    ) {
        require(bytes(encryptedAnalyses[analysisId].creator).length > 0, "Analysis does not exist");
        EncryptedAnalysis storage data = encryptedAnalyses[analysisId];
        
        return (
            data.publicMetadata,
            data.creator,
            data.timestamp,
            data.isProcessed,
            data.decryptedResult
        );
    }
    
    function getAllAnalysisIds() external view returns (string[] memory) {
        return analysisIds;
    }
    
    function verifyContractActive() public pure returns (bool) {
        return true;
    }
}

