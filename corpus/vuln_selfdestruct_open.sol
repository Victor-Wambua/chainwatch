// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract KillableOpen {
    address public owner;
    constructor() { owner = msg.sender; }
    function close() external {
        selfdestruct(payable(msg.sender));
    }
}
