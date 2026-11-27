// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract WalletMsgSender {
    address public owner;
    constructor() { owner = msg.sender; }
    function sweep(address to) external {
        require(msg.sender == owner, "not owner");
        payable(to).transfer(address(this).balance);
    }
    receive() external payable {}
}
