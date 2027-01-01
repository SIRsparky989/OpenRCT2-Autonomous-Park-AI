/* Bundle the modular sources into ONE native OpenRCT2 plugin; no npm dependencies. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'motor-manifest.json'), 'utf8'));

function build(testMode = false) {
    const source = [
        '/* Autonomous Park AI v0.41.2 – Recovery / Scenario Learning Accuracy',
        ' * Author: Sebastian Meijer. Generated from src/; edit motor files, not this bundle.',
        ' * Live telemetry inspired by Live Ride Measurements (Felix Janus / Phelicks).',
        ' * https://github.com/Phelicks/openrct2-live-ride-measurements',
        ' * See README.md. Single player only. Existing native action safeguards retained.',
        ' */',
        '(function () {',
        '    "use strict";',
    ];
    for (const motor of manifest.modules) {
        let content = fs.readFileSync(path.join(root, motor.path), 'utf8');
        if (testMode) {
            // Debug access is ONLY emitted into the in-memory test bundle.
            const extra = [];
            for (const name of motor.functions.concat(motor.variables)) {
                if (motor.exports.includes(name)) {
                    if (motor.variables.includes(name) && !motor.writableExports.includes(name)) {
                        extra.push('set ' + name + '(v) { ' + name + ' = v; }');
                    }
                    continue;
                }
                extra.push(motor.functions.includes(name) ? name + ': ' + name :
                    'get ' + name + '() { return ' + name + '; }, set ' + name + '(v) { ' + name + ' = v; }');
            }
            const marker = '    return Object.freeze({';
            const index = content.lastIndexOf(marker);
            if (index < 0) throw new Error('Missing motor interface: ' + motor.id);
            const tail = content.slice(index + marker.length);
            const existing = tail.trimStart()[0] !== '}';
            content = content.slice(0, index + marker.length) +
                (extra.length ? '\n        ' + extra.join(',\n        ') + (existing ? ',' : '') : '') + tail;
        }
        source.push(content);
    }
    source.push(
        '    // Composition root: construct every private motor before initializing in original order.',
        '    var engines = Object.create(null);',
        '    var initializers = [];',
        '    function registerInitializer(order, fn) { initializers.push({ order: order, fn: fn }); }'
    );
    for (const motor of manifest.modules) {
        source.push('    engines.' + motor.id + ' = ' + motor.factory + '(engines, registerInitializer);');
    }
    source.push('    Object.freeze(engines);');
    if (testMode) source.push('    globalThis.__testEngines = engines;');
    source.push(
        '    initializers.sort(function (a, b) { return a.order - b.order; });',
        '    initializers.forEach(function (item) { item.fn(); });',
        '    initializers = null;',
        '})();',
        ''
    );
    const bundled = source.join('\n');
    new vm.Script(bundled, { filename: 'OpenRCT2-Autonomous-Park-AI.js' });
    return bundled;
}

if (require.main === module) {
    const dest = path.join(root, 'OpenRCT2-Autonomous-Park-AI.js');
    fs.writeFileSync(dest, build());
    console.log('Built ' + manifest.modules.length + ' motors -> ' + dest);
}

module.exports = { build, manifest };
