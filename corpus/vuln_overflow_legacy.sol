// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.6.12;
contract TokenLegacy {
    mapping(address => uint256) public balances;
    function transfer(address to, uint256 amt) public {
        require(balances[msg.sender] - amt >= 0);
        balances[msg.sender] -= amt;
        balances[to] += amt;
    }
}
