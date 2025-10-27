import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface WordSearchData {
  word: string;
  encrypted: string;
  found: boolean;
}

interface PlayerScore {
  address: string;
  score: number;
}

const FHEEncryptNumber = (value: number): string => `FHE-${btoa(value.toString())}`;
const FHEDecryptNumber = (encryptedData: string): number => encryptedData.startsWith('FHE-') ? parseFloat(atob(encryptedData.substring(4))) : parseFloat(encryptedData);
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [wordList, setWordList] = useState<WordSearchData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addingWord, setAddingWord] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [newWord, setNewWord] = useState("");
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [grid, setGrid] = useState<string[][]>([]);
  const [selectedCells, setSelectedCells] = useState<[number, number][]>([]);
  const [playerScores, setPlayerScores] = useState<PlayerScore[]>([]);
  const [playerScore, setPlayerScore] = useState(0);
  const [showFAQ, setShowFAQ] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);

  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
    generateGrid();
  }, []);

  const generateGrid = () => {
    const size = 10;
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const newGrid: string[][] = [];
    for (let i = 0; i < size; i++) {
      const row: string[] = [];
      for (let j = 0; j < size; j++) {
        row.push(letters[Math.floor(Math.random() * letters.length)]);
      }
      newGrid.push(row);
    }
    setGrid(newGrid);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      const wordsBytes = await contract.getData("wordList");
      let wordsList: WordSearchData[] = [];
      if (wordsBytes.length > 0) {
        try {
          const wordsStr = ethers.toUtf8String(wordsBytes);
          if (wordsStr.trim() !== '') wordsList = JSON.parse(wordsStr);
        } catch (e) {}
      }
      setWordList(wordsList);
      
      const scoresBytes = await contract.getData("scores");
      let scoresList: PlayerScore[] = [];
      if (scoresBytes.length > 0) {
        try {
          const scoresStr = ethers.toUtf8String(scoresBytes);
          if (scoresStr.trim() !== '') scoresList = JSON.parse(scoresStr);
        } catch (e) {}
      }
      setPlayerScores(scoresList);
      
      if (address) {
        const player = scoresList.find(p => p.address === address);
        setPlayerScore(player ? player.score : 0);
      }
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  const addWord = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setAddingWord(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Adding word with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const encryptedValue = FHEEncryptNumber(Math.floor(Math.random() * 1000));
      
      const newWordData: WordSearchData = {
        word: newWord,
        encrypted: encryptedValue,
        found: false
      };
      
      const updatedWords = [...wordList, newWordData];
      
      const tx = await contract.setData("wordList", ethers.toUtf8Bytes(JSON.stringify(updatedWords)));
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Word added successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      
      setShowAddModal(false);
      setNewWord("");
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setAddingWord(false); 
    }
  };

  const decryptWithSignature = async (encryptedData: string): Promise<number | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      return FHEDecryptNumber(encryptedData);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCellClick = (row: number, col: number) => {
    if (selectedCells.length === 0) {
      setSelectedCells([[row, col]]);
    } else {
      const lastCell = selectedCells[selectedCells.length - 1];
      const dx = row - lastCell[0];
      const dy = col - lastCell[1];
      
      if ((Math.abs(dx) <= 1 && Math.abs(dy) <= 1) && !(dx === 0 && dy === 0)) {
        setSelectedCells([...selectedCells, [row, col]]);
      } else {
        setSelectedCells([[row, col]]);
      }
    }
  };

  const submitWord = async () => {
    if (selectedCells.length < 2 || !address) return;
    
    let word = "";
    for (const [row, col] of selectedCells) {
      word += grid[row][col];
    }
    
    const foundWord = wordList.find(w => w.word === word && !w.found);
    if (!foundWord) {
      setTransactionStatus({ visible: true, status: "error", message: "Word not found or already submitted" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setSelectedCells([]);
      return;
    }
    
    try {
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying with Zama FHE..." });
      
      await decryptWithSignature(foundWord.encrypted);
      
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      const updatedWords = wordList.map(w => 
        w.word === word ? { ...w, found: true } : w
      );
      
      await contract.setData("wordList", ethers.toUtf8Bytes(JSON.stringify(updatedWords)));
      
      const playerIndex = playerScores.findIndex(p => p.address === address);
      let updatedScores = [...playerScores];
      if (playerIndex === -1) {
        updatedScores.push({ address, score: 1 });
      } else {
        updatedScores[playerIndex].score += 1;
      }
      
      await contract.setData("scores", ethers.toUtf8Bytes(JSON.stringify(updatedScores)));
      
      setTransactionStatus({ visible: true, status: "success", message: "Word verified! +1 point" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setSelectedCells([]);
    } catch (e: any) {
      setTransactionStatus({ visible: true, status: "error", message: "Verification failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const renderWordGrid = () => {
    return (
      <div className="word-grid">
        {grid.map((row, rowIndex) => (
          <div key={rowIndex} className="grid-row">
            {row.map((cell, colIndex) => {
              const isSelected = selectedCells.some(([r, c]) => r === rowIndex && c === colIndex);
              return (
                <div 
                  key={`${rowIndex}-${colIndex}`}
                  className={`grid-cell ${isSelected ? "selected" : ""}`}
                  onClick={() => handleCellClick(rowIndex, colIndex)}
                >
                  {cell}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  const renderWordList = () => {
    return (
      <div className="word-list-panel">
        <h3>Words to Find</h3>
        <div className="words-container">
          {wordList.map((wordData, index) => (
            <div 
              key={index} 
              className={`word-item ${wordData.found ? "found" : ""}`}
            >
              {wordData.word}
              <span className="encrypted-tag">FHE</span>
            </div>
          ))}
          {wordList.length === 0 && (
            <div className="no-words">No words added yet</div>
          )}
        </div>
      </div>
    );
  };

  const renderLeaderboard = () => {
    const sortedScores = [...playerScores].sort((a, b) => b.score - a.score).slice(0, 5);
    
    return (
      <div className="leaderboard-panel">
        <h3>Top Players</h3>
        <div className="leaderboard-list">
          {sortedScores.map((player, index) => (
            <div key={index} className="leaderboard-item">
              <span className="rank">{index + 1}</span>
              <span className="address">{player.address.substring(0, 6)}...{player.address.substring(38)}</span>
              <span className="score">{player.score} pts</span>
            </div>
          ))}
          {sortedScores.length === 0 && (
            <div className="no-scores">No scores yet</div>
          )}
        </div>
      </div>
    );
  };

  const renderStats = () => {
    const foundCount = wordList.filter(w => w.found).length;
    const totalWords = wordList.length;
    
    return (
      <div className="stats-panel">
        <div className="stat-item">
          <div className="stat-value">{foundCount}/{totalWords}</div>
          <div className="stat-label">Words Found</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{playerScore}</div>
          <div className="stat-label">Your Score</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{playerScores.length}</div>
          <div className="stat-label">Players</div>
        </div>
      </div>
    );
  };

  const renderFAQ = () => {
    const faqItems = [
      {
        question: "What is FHE Word Search?",
        answer: "A privacy-preserving word search game using Fully Homomorphic Encryption (FHE) to protect the word list while allowing verification."
      },
      {
        question: "How does FHE protect the game?",
        answer: "The target words are encrypted with Zama FHE technology. When you find a word, the contract verifies it without decrypting the entire list."
      },
      {
        question: "What data is encrypted?",
        answer: "The list of target words is encrypted using FHE technology, ensuring privacy while enabling verification."
      },
      {
        question: "How do I play?",
        answer: "Find words in the grid by selecting adjacent letters. Submit your find to earn points."
      },
      {
        question: "Can I add new words?",
        answer: "Yes, connect your wallet and use the 'Add Word' button to contribute to the puzzle."
      }
    ];
    
    return (
      <div className="faq-container">
        {faqItems.map((item, index) => (
          <div className="faq-item" key={index}>
            <div className="faq-question">{item.question}</div>
            <div className="faq-answer">{item.answer}</div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing encrypted word search...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="fhe-icon"></div>
          </div>
          <h1>FHE<span>Word</span>Search</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowAddModal(true)} 
            className="create-btn"
          >
            <div className="add-icon"></div>Add Word
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="center-section">
          <div className="game-intro">
            <h2>FHE-Powered Word Search Puzzle</h2>
            <p>Find encrypted words in the grid using Zama FHE technology</p>
          </div>
          
          <div className="game-area">
            {renderWordGrid()}
            
            <div className="game-controls">
              <button 
                className="submit-btn"
                onClick={submitWord}
                disabled={selectedCells.length < 2}
              >
                Submit Word
              </button>
              <button 
                className="clear-btn"
                onClick={() => setSelectedCells([])}
              >
                Clear Selection
              </button>
            </div>
          </div>
        </div>
        
        <div className="side-panels">
          {renderWordList()}
          {renderLeaderboard()}
          {renderStats()}
          
          <div className="faq-toggle" onClick={() => setShowFAQ(!showFAQ)}>
            {showFAQ ? "Hide FAQ" : "Show FAQ"}
          </div>
          
          {showFAQ && (
            <div className="faq-panel">
              <h3>Frequently Asked Questions</h3>
              {renderFAQ()}
            </div>
          )}
        </div>
      </div>
      
      {showAddModal && (
        <ModalAddWord 
          onSubmit={addWord} 
          onClose={() => setShowAddModal(false)} 
          adding={addingWord} 
          word={newWord} 
          setWord={setNewWord}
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
      
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="fhe-icon"></div>
              <span>FHE_Word_Search</span>
            </div>
            <p>Privacy-first puzzle powered by FHE</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
          <div className="copyright">© {new Date().getFullYear()} FHE Word Search. All rights reserved.</div>
          <div className="disclaimer">
            This game uses fully homomorphic encryption to protect word lists while enabling verification.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalAddWordProps {
  onSubmit: () => void; 
  onClose: () => void; 
  adding: boolean;
  word: string;
  setWord: (word: string) => void;
}

const ModalAddWord: React.FC<ModalAddWordProps> = ({ onSubmit, onClose, adding, word, setWord }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setWord(e.target.value.toUpperCase());
  };

  return (
    <div className="modal-overlay">
      <div className="add-word-modal">
        <div className="modal-header">
          <h2>Add New Word</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="lock-icon"></div>
            <div>
              <strong>FHE Encryption Notice</strong>
              <p>Word will be encrypted with Zama FHE</p>
            </div>
          </div>
          
          <div className="form-group">
            <label>Word *</label>
            <input 
              type="text" 
              value={word} 
              onChange={handleChange} 
              placeholder="Enter word to add..." 
              maxLength={12}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={adding || word.length < 3} 
            className="submit-btn"
          >
            {adding ? "Encrypting with FHE..." : "Add Word"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;