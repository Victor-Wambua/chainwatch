// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract OwnerOpen {
    address public owner;
    constructor() { owner = msg.sender; }
    function setOwner(address next) external {
        owner = next;
    }
}
