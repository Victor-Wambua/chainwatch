// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract PayerSafe {
    address public payee;
    constructor(address p) { payee = p; }
    function pay() external payable {
        (bool ok, ) = payee.call{value: msg.value}("");
        require(ok, "pay failed");
    }
}
