// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract VaultGuarded {
    mapping(address => uint256) public balances;
    uint256 private _lock = 1;
    modifier nonReentrant() { require(_lock == 1, "re"); _lock = 2; _; _lock = 1; }
    function deposit() external payable { balances[msg.sender] += msg.value; }
    function withdraw(uint256 amount) external nonReentrant {
        require(balances[msg.sender] >= amount, "low");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send failed");
        balances[msg.sender] -= amount;
    }
}
