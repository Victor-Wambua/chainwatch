// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract LiquidityControls {
    address public owner;
    bool public tradingEnabled;
    uint256 public maxTxAmount;
    constructor() { owner = msg.sender; maxTxAmount = 1000; }
    modifier onlyOwner() { require(msg.sender == owner, "not owner"); _; }
    function enableTrading() external onlyOwner { tradingEnabled = true; }
    function setMaxTxAmount(uint256 v) external onlyOwner { require(v >= 100, "min"); maxTxAmount = v; }
    function removeLiquidity(address pair, uint256 amount) external onlyOwner { pair; amount; }
}
