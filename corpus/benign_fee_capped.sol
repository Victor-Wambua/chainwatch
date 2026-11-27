// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract FeeCapped {
    address public owner;
    uint256 public sellFee;
    constructor() { owner = msg.sender; }
    modifier onlyOwner() { require(msg.sender == owner, "not owner"); _; }
    function setSellFee(uint256 fee) external onlyOwner {
        require(fee <= 10, "fee too high");
        sellFee = fee;
    }
}
