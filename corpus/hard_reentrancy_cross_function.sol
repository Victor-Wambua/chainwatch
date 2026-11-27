// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
// Known limitation case: the external call is inside a helper, the write happens in the caller.
pragma solidity ^0.8.20;
contract CrossFn {
    mapping(address => uint256) public balances;
    function _send(address to, uint256 amount) internal {
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send failed");
    }
    function withdraw(uint256 amount) external {
        require(balances[msg.sender] >= amount, "low");
        _send(msg.sender, amount);
        balances[msg.sender] -= amount;
    }
}
