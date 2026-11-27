// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract OwnerGuarded {
    address public owner;
    constructor() { owner = msg.sender; }
    modifier onlyOwner() { require(msg.sender == owner, "not owner"); _; }
    function transferOwnership(address next) external onlyOwner {
        require(next != address(0), "zero");
        owner = next;
    }
}
