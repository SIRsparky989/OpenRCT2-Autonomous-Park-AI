/*
 * Autonomous Park AI v0.22.0 – core/nativeObjects
 * Owns native objects responsibilities.
 * Explicit dependencies: none
 * Private variables and functions remain in this motor closure.
 */
function createNativeObjectsMotor(engines, registerInitializer) {
    "use strict";

    function objects(type) {
        return typeof objectManager !== 'undefined' ? objectManager.getAllObjects(type) : context.getAllObjects(type);
    }

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        objects: objects
    });
}
