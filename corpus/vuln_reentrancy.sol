// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract VaultVuln {
    mapping(address => uint256) public balances;
    function deposit() external payable { balances[msg.sender] += msg.value; }
    function withdraw(uint256 amount) external {
        require(balances[msg.sender] >= amount, "low");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send failed");
        balances[msg.sender] -= amount;
    }
}
