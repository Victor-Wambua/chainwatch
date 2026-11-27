// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract ForwarderVuln {
    address public owner;
    function execute(address target, bytes calldata data) external {
        (bool ok, ) = target.delegatecall(data);
        require(ok, "failed");
    }
}
