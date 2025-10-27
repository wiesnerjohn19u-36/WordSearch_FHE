# FHE-based Word Search Puzzle

Dive into the world of encrypted challenges with the **FHE-based Word Search Puzzle**! This unique puzzle game utilizes **Zama's Fully Homomorphic Encryption technology**, offering a fresh twist on traditional word searches. Players can engage in thrilling gameplay while ensuring their solution submissions are secured and validated without compromising their privacy.

## The Challenge of Word Search Games

Traditional word search puzzles can often feel repetitive and predictable. Players may exploit their knowledge to find answers using external tools or scripts, which undermines the integrity of the game. How can we maintain the excitement and challenge of the gameplay while ensuring fairness and confidentiality?

## Unlocking the Power of FHE

Our solution employs **Fully Homomorphic Encryption (FHE)**, a groundbreaking approach to secure computation. By leveraging **Zama's open-source libraries** such as **Concrete**, we encrypt lists of target words within a letter matrix. Players interact with encrypted data, ensuring that their guesses remain confidential. The smart contract performs homomorphic verification to check if the player's submitted coordinates correspond to words within the encrypted list, creating an engaging and secure environment.

## Noteworthy Features

- **Encrypted Word List**: The target word list is FHE encrypted, protecting player data.
- **Homomorphic Verification**: Players submit the coordinates of found words, which the contract verifies without revealing the underlying data.
- **Fair Play**: Prevents players from using scripts to find answers in advance, ensuring a level playing field.
- **Interactive Gameplay**: Combines education, entertainment, and cognitive challenges within an engaging format.

## Technology Stack

The main technologies powering this project include:

- **Zama FHE SDK**: For implementing confidential computing.
- **Solidity**: Smart contract development.
- **Node.js**: Backend services.
- **Hardhat**: For local Ethereum development.

## Project Structure

Here's a quick overview of the project directory structure:

```plaintext
WordSearch_FHE/
├── contracts/
│   └── WordSearch_FHE.sol
├── scripts/
│   └── deploy.js
├── test/
│   └── WordSearch_FHE.test.js
├── package.json
├── hardhat.config.js
└── README.md
```

## Setting Up Your Environment

To get started with the **FHE-based Word Search Puzzle**, please follow these installation instructions:

1. Ensure you have **Node.js** installed on your machine.
2. Navigate into the project directory.
3. Run the following command to install the necessary dependencies:

```bash
npm install
```

This will fetch all required libraries, including Zama's FHE technologies, allowing you to interact with the encrypted functionalities seamlessly. 

### ⚠️ Important: 
**Do not use `git clone` or any URLs to set up the project.**

## Building and Running the Project

Once you've set everything up, you can compile, deploy, and run your puzzle with the following commands:

1. **Compile the contracts**: 
   ```bash
   npx hardhat compile
   ```

2. **Run tests** to ensure everything works as intended:
   ```bash
   npx hardhat test
   ```

3. **Deploy the contract** to a chosen network:
   ```bash
   npx hardhat run scripts/deploy.js
   ```

## Example Code Snippet

Here’s a glimpse of how the core functionality is coded in the `WordSearch_FHE.sol` contract:

```solidity
pragma solidity ^0.8.0;

contract WordSearch_FHE {
    // Target words stored as encrypted data
    bytes32 public encryptedWordList;

    // Event to log found words
    event WordFound(string word, address player);

    // Function to verify submitted word coordinates
    function verifyWord(uint256 x, uint256 y) public {
        // Logic for homomorphically verifying coordinates against encrypted data
        bool found = homomorphicCheck(x, y);
        require(found, "Word not found in the matrix!");

        emit WordFound(decryptWord(x, y), msg.sender);
    }
    
    // Implement homomorphicCheck and decryption logic...
}
```

This snippet demonstrates how the smart contract handles the submission of coordinates and event logging upon successful verification. The homomorphic check and decryption logic represent the heart of the game's secure operations.

## Acknowledgements

### Powered by Zama

We extend our heartfelt gratitude to the Zama team for their pioneering work and the open-source tools that empower developers like us to create confidential and secure blockchain applications. The innovation behind Fully Homomorphic Encryption is a game-changer, and we are proud to incorporate it into our project.

---
Get ready to challenge your mind while safeguarding your privacy with the **FHE-based Word Search Puzzle**! Enjoy the fun of solving puzzles like never before!
