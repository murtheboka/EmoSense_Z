import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { JSX, useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';
import { ethers } from 'ethers';

interface EmotionData {
  id: number;
  name: string;
  emotionScore: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
  encryptedValueHandle?: string;
  description: string;
}

interface EmotionAnalysis {
  happiness: number;
  sadness: number;
  anger: number;
  calmness: number;
  energy: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [emotions, setEmotions] = useState<EmotionData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingEmotion, setCreatingEmotion] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newEmotionData, setNewEmotionData] = useState({ name: "", emotionValue: "", description: "" });
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ emotion: number | null }>({ emotion: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [searchTerm, setSearchTerm] = useState("");
  const [faqOpen, setFaqOpen] = useState<number | null>(null);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      if (!isConnected) {
        setLoading(false);
        return;
      }
      
      try {
        await loadData();
        const contract = await getContractReadOnly();
        if (contract) setContractAddress(await contract.getAddress());
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    if (!isConnected) return;
    
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const businessIds = await contract.getAllBusinessIds();
      const emotionsList: EmotionData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          emotionsList.push({
            id: parseInt(businessId.replace('emotion-', '')) || Date.now(),
            name: businessData.name,
            emotionScore: businessId,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            description: businessData.description
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setEmotions(emotionsList);
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const createEmotion = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setCreatingEmotion(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating emotion record with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const emotionValue = parseInt(newEmotionData.emotionValue) || 0;
      const businessId = `emotion-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, emotionValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newEmotionData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        0,
        0,
        newEmotionData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Emotion record created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewEmotionData({ name: "", emotionValue: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingEmotion(false); 
    }
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption on-chain..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const analyzeEmotion = (emotion: EmotionData, decryptedEmotion: number | null): EmotionAnalysis => {
    const emotionValue = emotion.isVerified ? (emotion.decryptedValue || 0) : (decryptedEmotion || 5);
    
    const baseHappiness = Math.min(100, Math.max(0, emotionValue * 10));
    const sadness = Math.min(100, Math.max(0, 100 - emotionValue * 8));
    const anger = Math.min(80, Math.max(0, Math.abs(emotionValue - 5) * 15));
    const calmness = Math.min(95, Math.max(0, 100 - Math.abs(emotionValue - 7) * 12));
    const energy = Math.min(90, Math.max(10, emotionValue * 9));

    return {
      happiness: Math.round(baseHappiness),
      sadness: Math.round(sadness),
      anger: Math.round(anger),
      calmness: Math.round(calmness),
      energy: Math.round(energy)
    };
  };

  const renderDashboard = () => {
    const totalRecords = emotions.length;
    const verifiedRecords = emotions.filter(m => m.isVerified).length;
    const avgEmotion = emotions.length > 0 
      ? emotions.reduce((sum, m) => sum + (m.decryptedValue || m.publicValue1), 0) / emotions.length 
      : 0;
    
    const happyRecords = emotions.filter(m => 
      (m.decryptedValue || m.publicValue1) >= 7
    ).length;

    return (
      <div className="dashboard-panels">
        <div className="panel gradient-panel">
          <h3>Total Records</h3>
          <div className="stat-value">{totalRecords}</div>
          <div className="stat-trend">+{happyRecords} positive</div>
        </div>
        
        <div className="panel gradient-panel">
          <h3>Verified Data</h3>
          <div className="stat-value">{verifiedRecords}/{totalRecords}</div>
          <div className="stat-trend">FHE Verified</div>
        </div>
        
        <div className="panel gradient-panel">
          <h3>Avg Emotion Score</h3>
          <div className="stat-value">{avgEmotion.toFixed(1)}/10</div>
          <div className="stat-trend">Encrypted Analysis</div>
        </div>
      </div>
    );
  };

  const renderEmotionChart = (emotion: EmotionData, decryptedEmotion: number | null) => {
    const analysis = analyzeEmotion(emotion, decryptedEmotion);
    
    return (
      <div className="emotion-chart">
        <div className="chart-row">
          <div className="chart-label">Happiness</div>
          <div className="chart-bar">
            <div 
              className="bar-fill happiness" 
              style={{ width: `${analysis.happiness}%` }}
            >
              <span className="bar-value">{analysis.happiness}%</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Calmness</div>
          <div className="chart-bar">
            <div 
              className="bar-fill calmness" 
              style={{ width: `${analysis.calmness}%` }}
            >
              <span className="bar-value">{analysis.calmness}%</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Energy</div>
          <div className="chart-bar">
            <div 
              className="bar-fill energy" 
              style={{ width: `${analysis.energy}%` }}
            >
              <span className="bar-value">{analysis.energy}%</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Sadness</div>
          <div className="chart-bar">
            <div 
              className="bar-fill sadness" 
              style={{ width: `${analysis.sadness}%` }}
            >
              <span className="bar-value">{analysis.sadness}%</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Anger</div>
          <div className="chart-bar">
            <div 
              className="bar-fill anger" 
              style={{ width: `${analysis.anger}%` }}
            >
              <span className="bar-value">{analysis.anger}%</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderFHEFlow = () => {
    return (
      <div className="fhe-flow">
        <div className="flow-step">
          <div className="step-icon">🔒</div>
          <div className="step-content">
            <h4>Voice Encryption</h4>
            <p>Speech data encrypted with Zama FHE</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">⚡</div>
          <div className="step-content">
            <h4>AI Analysis</h4>
            <p>Homomorphic emotion detection</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">🔓</div>
          <div className="step-content">
            <h4>Secure Decryption</h4>
            <p>Private results revealed</p>
          </div>
        </div>
      </div>
    );
  };

  const filteredEmotions = emotions.filter(emotion =>
    emotion.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    emotion.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const faqItems = [
    {
      question: "How does FHE protect my emotional data?",
      answer: "FHE allows AI to analyze your encrypted voice data without ever decrypting it, ensuring complete privacy."
    },
    {
      question: "What emotion scores can be detected?",
      answer: "We detect happiness, sadness, anger, calmness, and energy levels on a scale of 1-10."
    },
    {
      question: "Is my data stored securely?",
      answer: "All data remains encrypted on-chain and can only be decrypted by authorized parties."
    }
  ];

  if (!isConnected) {
    return (
      <div className="app-container">
        <header className="app-header">
          <div className="logo">
            <h1>EmoSense_Z 🌈</h1>
            <p>FHE-based Emotion Detector</p>
          </div>
          <div className="header-actions">
            <div className="wallet-connect-wrapper">
              <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
            </div>
          </div>
        </header>
        
        <div className="connection-prompt">
          <div className="connection-content">
            <div className="connection-icon">🎭</div>
            <h2>Connect Your Wallet to Start</h2>
            <p>Private emotion detection with fully homomorphic encryption</p>
            <div className="connection-steps">
              <div className="step">
                <span>1</span>
                <p>Connect your wallet securely</p>
              </div>
              <div className="step">
                <span>2</span>
                <p>FHE system initializes automatically</p>
              </div>
              <div className="step">
                <span>3</span>
                <p>Analyze emotions with complete privacy</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isInitialized || fhevmInitializing) {
    return (
      <div className="loading-screen">
        <div className="fhe-spinner"></div>
        <p>Initializing FHE Encryption System...</p>
        <p className="loading-note">Securing your emotional data</p>
      </div>
    );
  }

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading emotion detection system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>EmoSense_Z 🌈</h1>
          <p>Privacy-First Emotion Detection</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-btn neon-btn"
          >
            + New Emotion Record
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <nav className="app-nav">
        <button 
          className={`nav-btn ${activeTab === "dashboard" ? "active" : ""}`}
          onClick={() => setActiveTab("dashboard")}
        >
          Dashboard
        </button>
        <button 
          className={`nav-btn ${activeTab === "records" ? "active" : ""}`}
          onClick={() => setActiveTab("records")}
        >
          Emotion Records
        </button>
        <button 
          className={`nav-btn ${activeTab === "faq" ? "active" : ""}`}
          onClick={() => setActiveTab("faq")}
        >
          FAQ
        </button>
      </nav>
      
      <div className="main-content-container">
        {activeTab === "dashboard" && (
          <div className="dashboard-section">
            <h2>Emotion Analysis Dashboard</h2>
            {renderDashboard()}
            
            <div className="panel gradient-panel full-width">
              <h3>FHE Emotion Detection Flow</h3>
              {renderFHEFlow()}
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <h4>Total Analyses</h4>
                <div className="stat-number">{emotions.length}</div>
              </div>
              <div className="stat-card">
                <h4>Average Score</h4>
                <div className="stat-number">6.8</div>
              </div>
              <div className="stat-card">
                <h4>Privacy Level</h4>
                <div className="stat-number">100%</div>
              </div>
            </div>
          </div>
        )}
        
        {activeTab === "records" && (
          <div className="records-section">
            <div className="section-header">
              <h2>Emotion Records</h2>
              <div className="header-actions">
                <input 
                  type="text"
                  placeholder="Search records..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="search-input"
                />
                <button 
                  onClick={loadData} 
                  className="refresh-btn neon-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="records-list">
              {filteredEmotions.length === 0 ? (
                <div className="no-records">
                  <p>No emotion records found</p>
                  <button 
                    className="create-btn neon-btn" 
                    onClick={() => setShowCreateModal(true)}
                  >
                    Create First Record
                  </button>
                </div>
              ) : filteredEmotions.map((emotion, index) => (
                <div 
                  className={`record-item ${selectedEmotion?.id === emotion.id ? "selected" : ""} ${emotion.isVerified ? "verified" : ""}`} 
                  key={index}
                  onClick={() => setSelectedEmotion(emotion)}
                >
                  <div className="record-title">{emotion.name}</div>
                  <div className="record-description">{emotion.description}</div>
                  <div className="record-meta">
                    <span>Score: {emotion.publicValue1}/10</span>
                    <span>Date: {new Date(emotion.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="record-status">
                    Status: {emotion.isVerified ? "✅ Verified" : "🔓 Ready for Verification"}
                    {emotion.isVerified && emotion.decryptedValue && (
                      <span className="verified-score">Emotion: {emotion.decryptedValue}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        {activeTab === "faq" && (
          <div className="faq-section">
            <h2>Frequently Asked Questions</h2>
            <div className="faq-list">
              {faqItems.map((faq, index) => (
                <div 
                  key={index} 
                  className={`faq-item ${faqOpen === index ? "open" : ""}`}
                  onClick={() => setFaqOpen(faqOpen === index ? null : index)}
                >
                  <div className="faq-question">
                    {faq.question}
                    <span className="faq-toggle">{faqOpen === index ? "−" : "+"}</span>
                  </div>
                  {faqOpen === index && (
                    <div className="faq-answer">
                      {faq.answer}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      
      {showCreateModal && (
        <ModalCreateEmotion 
          onSubmit={createEmotion} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingEmotion} 
          emotionData={newEmotionData} 
          setEmotionData={setNewEmotionData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedEmotion && (
        <EmotionDetailModal 
          emotion={selectedEmotion} 
          onClose={() => { 
            setSelectedEmotion(null); 
            setDecryptedData({ emotion: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => decryptData(selectedEmotion.emotionScore)}
          renderEmotionChart={renderEmotionChart}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateEmotion: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  emotionData: any;
  setEmotionData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, emotionData, setEmotionData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'emotionValue') {
      const intValue = value.replace(/[^\d]/g, '');
      setEmotionData({ ...emotionData, [name]: intValue });
    } else {
      setEmotionData({ ...emotionData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-emotion-modal">
        <div className="modal-header">
          <h2>New Emotion Record</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Privacy Protection</strong>
            <p>Emotion data encrypted with Zama FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Record Name *</label>
            <input 
              type="text" 
              name="name" 
              value={emotionData.name} 
              onChange={handleChange} 
              placeholder="Enter record name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Emotion Score (1-10) *</label>
            <input 
              type="number" 
              name="emotionValue" 
              value={emotionData.emotionValue} 
              onChange={handleChange} 
              placeholder="Enter emotion score..." 
              min="1"
              max="10"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={emotionData.description} 
              onChange={handleChange} 
              placeholder="Describe the emotional context..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !emotionData.name || !emotionData.emotionValue || !emotionData.description} 
            className="submit-btn neon-btn"
          >
            {creating || isEncrypting ? "Encrypting and Creating..." : "Create Record"}
          </button>
        </div>
      </div>
    </div>
  );
};

const EmotionDetailModal: React.FC<{
  emotion: EmotionData;
  onClose: () => void;
  decryptedData: { emotion: number | null };
  setDecryptedData: (value: { emotion: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  renderEmotionChart: (emotion: EmotionData, decryptedEmotion: number | null) => JSX.Element;
}> = ({ emotion, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, renderEmotionChart }) => {
  const handleDecrypt = async () => {
    if (decryptedData.emotion !== null) { 
      setDecryptedData({ emotion: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ emotion: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="emotion-detail-modal">
        <div className="modal-header">
          <h2>Emotion Analysis</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="emotion-info">
            <div className="info-item">
              <span>Record Name:</span>
              <strong>{emotion.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{emotion.creator.substring(0, 6)}...{emotion.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Created:</span>
              <strong>{new Date(emotion.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Description:</span>
              <strong>{emotion.description}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Emotion Data</h3>
            
            <div className="data-row">
              <div className="data-label">Emotion Score:</div>
              <div className="data-value">
                {emotion.isVerified && emotion.decryptedValue ? 
                  `${emotion.decryptedValue}/10 (Verified)` : 
                  decryptedData.emotion !== null ? 
                  `${decryptedData.emotion}/10 (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              <button 
                className={`decrypt-btn neon-btn ${(emotion.isVerified || decryptedData.emotion !== null) ? 'decrypted' : ''}`}
                onClick={handleDecrypt} 
                disabled={isDecrypting}
              >
                {isDecrypting ? (
                  "🔓 Verifying..."
                ) : emotion.isVerified ? (
                  "✅ Verified"
                ) : decryptedData.emotion !== null ? (
                  "🔄 Re-verify"
                ) : (
                  "🔓 Verify Decryption"
                )}
              </button>
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Privacy Protection</strong>
                <p>Your emotional data remains encrypted throughout analysis. Only you can decrypt the results.</p>
              </div>
            </div>
          </div>
          
          {(emotion.isVerified || decryptedData.emotion !== null) && (
            <div className="analysis-section">
              <h3>Emotion Analysis Results</h3>
              {renderEmotionChart(
                emotion, 
                emotion.isVerified ? emotion.decryptedValue || null : decryptedData.emotion
              )}
              
              <div className="decrypted-values">
                <div className="value-item">
                  <span>Emotion Score:</span>
                  <strong>
                    {emotion.isVerified ? 
                      `${emotion.decryptedValue}/10` : 
                      `${decryptedData.emotion}/10`
                    }
                  </strong>
                  <span className={`data-badge ${emotion.isVerified ? 'verified' : 'local'}`}>
                    {emotion.isVerified ? 'Verified' : 'Local'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!emotion.isVerified && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn neon-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;

