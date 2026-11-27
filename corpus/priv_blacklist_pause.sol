// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract BlacklistPause {
    address public owner;
    bool public paused;
    mapping(address => bool) public blacklisted;
    constructor() { owner = msg.sender; }
    modifier onlyOwner() { require(msg.sender == owner, "not owner"); _; }
    function pause() external onlyOwner { paused = true; }
    function unpause() external onlyOwner { paused = false; }
    function blacklist(address who) external onlyOwner { blacklisted[who] = true; }
    function transfer(address, uint256) external view returns (bool) {
        require(!paused && !blacklisted[msg.sender], "blocked");
        return true;
    }
}
