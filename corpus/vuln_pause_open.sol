// SYNTHETIC TEST CORPUS - authored for ChainWatch analyzer tests. Not a real contract. Do not deploy.
pragma solidity ^0.8.20;
contract PauseOpen {
    bool public paused;
    function pause() external {
        paused = true;
    }
}
