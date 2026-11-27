// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
// Access control through a custom helper inside require; should be recognised as restricted.
pragma solidity ^0.8.20;
contract CustomAuth {
    mapping(address => bool) public operators;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    constructor() { operators[msg.sender] = true; }
    function mint(address to, uint256 amount) external {
        require(operators[msg.sender], "not operator");
        totalSupply += amount;
        balanceOf[to] += amount;
    }
}
