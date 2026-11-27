// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract ForwarderFixed {
    address public owner;
    address public immutable library_;
    constructor(address lib) { owner = msg.sender; library_ = lib; }
    function execute(bytes calldata data) external {
        require(msg.sender == owner, "not owner");
        (bool ok, ) = library_.delegatecall(data);
        require(ok, "failed");
    }
}
