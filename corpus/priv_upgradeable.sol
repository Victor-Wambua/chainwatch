// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract UpgradeableProxy {
    bytes32 internal constant IMPL_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    address public admin;
    constructor(address impl) { admin = msg.sender; _set(impl); }
    function _set(address impl) internal {
        bytes32 s = IMPL_SLOT;
        assembly { sstore(s, impl) }
    }
    function upgradeTo(address impl) external {
        require(msg.sender == admin, "not admin");
        _set(impl);
    }
    fallback() external payable {
        bytes32 s = IMPL_SLOT;
        address impl;
        assembly { impl := sload(s) }
        (bool ok, bytes memory ret) = impl.delegatecall(msg.data);
        require(ok, "fail");
        assembly { return(add(ret, 32), mload(ret)) }
    }
}
