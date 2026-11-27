// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
// Known false-positive case: the receiver is a fixed treasury address set in the constructor, so re-entry by an attacker is not possible.
pragma solidity ^0.8.20;
contract TrustedReceiver {
    address public immutable treasury;
    uint256 public totalCollected;
    constructor(address t) { treasury = t; }
    function collect() external payable {
        (bool ok, ) = treasury.call{value: msg.value}("");
        require(ok, "fail");
        totalCollected += msg.value;
    }
}
