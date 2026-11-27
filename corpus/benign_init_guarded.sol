// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract InitGuarded {
    address public owner;
    bool private initialized;
    function initialize(address newOwner) external {
        require(!initialized, "already initialized");
        initialized = true;
        owner = newOwner;
    }
}
