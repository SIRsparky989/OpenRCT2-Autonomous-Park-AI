/*
 * Autonomous Park AI v0.22.0 – core/updateCheck
 * Owns update check responsibilities.
 * Explicit dependencies: config, lifecycle, mainWindow
 * Private variables and functions remain in this motor closure.
 */
function createUpdateCheckMotor(engines, registerInitializer) {
    "use strict";

    var UPDATE_RELEASE_URL;
    var UPDATE_HTTP_URL;
    var UPDATE_TIMEOUT_MS;
    var UPDATE_RETRY_MS;
    var updateStarted;
    var updateStatus;
    var updateSequence;
    var updateSocket;
    var updateTimer;

    function parseReleaseVersion(value){
        if (typeof value !== 'string')return null;
        var m = value.trim().match(/^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/i);
        return m ? [ + m[1], + m[2], + m[3]]:null;
    }

    function compareReleaseVersions(a, b){
        var x = parseReleaseVersion(a), y = parseReleaseVersion(b);
        if (!x || !y)return null;
        for (var i = 0; i < 3; i++){
            if (x[i] !== y[i])return x[i] < y[i] ? - 1:1;
        }
        return 0;
    }

    function closeUpdateSocket(){
        var s = updateSocket;
        updateSocket = null;
        if (s)try{
            s.destroy({});
        }catch (e){
        }
    }

    function clearUpdateTimer(){
        var t = updateTimer;
        updateTimer = null;
        if (t !== null && typeof context.clearTimeout === 'function')try{
            context.clearTimeout(t);
        }catch (e){
        }
    }

    function resetUpdateCheck(){
        updateSequence++;
        updateStarted = false;
        updateStatus = 'Update: not checked';
        clearUpdateTimer();
        closeUpdateSocket();
    }

    function checkUpdateOnce(){
        if (updateStarted || !engines.lifecycle.supported())return;
        updateStarted = true;
        var token = ++updateSequence, done = false;
        function current(){
            return !done && token === updateSequence;
        }
        function finish(version, reason){
            if (!current())return;
            done = true;
            clearUpdateTimer();
            closeUpdateSocket();
            var cmp = compareReleaseVersions(engines.config.VERSION, version), remote = parseReleaseVersion(version);
            var remoteText = remote ? 'v' + remote.join('.'):'';
            updateStatus = cmp === null ? 'Update: unavailable (' + (reason || 'invalid response') + ')':
            cmp < 0 ? 'Update: OUTDATED (' + remoteText + ')':
            cmp > 0 ? 'Update: AHEAD (public ' + remoteText + ')':'Update: UP-TO-DATE (' + remoteText + ')';
            console.log('[Park AI] ' + updateStatus);
            engines.mainWindow.refresh();
        }
        var http = UPDATE_HTTP_URL.match(/^http:\/\/([a-z0-9.-]+)(?::(\d{1,5}))?(\/[A-Za-z0-9._~\/-]*)?$/i);
        if (typeof fetch !== 'function' && (!http || typeof network.createSocket !== 'function')){
            finish(null, 'no update transport');
            return;
        }
        if (typeof context.setTimeout !== 'function'){
            finish(null, 'no timeout API');
            return;
        }
        function schedule(fn, delay){
            try{
                updateTimer = context.setTimeout(fn, delay);
                return true;
            }catch (e){
                finish(null, 'timer unavailable');
                return false;
            }
        }
        updateStatus = 'Update: checking';
        engines.mainWindow.refresh();
        // Prefer end-to-end HTTPS when a compatible runtime provides fetch.
        if (typeof fetch === 'function'){
            if (!schedule(function(){
                finish(null, 'timeout');
            }, UPDATE_TIMEOUT_MS))return;
            try{
                fetch(UPDATE_RELEASE_URL, {headers:{Accept:'application/vnd.github+json'}, cache:'no-store'}).then(function(r){
                    if (!r.ok)throw Error('HTTP ' + r.status);
                    return r.json();
                }).then(function(r){
                    finish(r && !r.draft && !r.prerelease ? r.tag_name:null);
                }, function(){
                    finish(null, 'network');
                });
            }catch (e){
                finish(null, 'network');
            }
            return;
        }
        // Native TCP transport: one bounded retry for a cold start or transient
        // connection failure. No redirects, polling, secrets or downloads.
        var host = http[1], port = http[2] ? + http[2]:80, path = http[3] || '/';
        if (port < 1 || port > 65535){
            finish(null, 'bad endpoint');
            return;
        }
        function attempt(number){
            if (!current())return;
            if (!engines.lifecycle.supported()){
                finish(null, 'not in single player');
                return;
            }
            var ended = false, data = '';
            function active(){
                return current() && !ended;
            }
            function complete(version, reason, retryable){
                if (!active())return;
                ended = true;
                clearUpdateTimer();
                closeUpdateSocket();
                if (retryable && number === 1){
                    updateStatus = 'Update: retrying';
                    engines.mainWindow.refresh();
                    schedule(function(){
                        if (!current())return;
                        updateTimer = null;
                        attempt(2);
                    }, UPDATE_RETRY_MS);
                    return;
                }
                finish(version, reason);
            }
            function inspect(closed){
                if (!active())return;
                var i = data.indexOf('\r\n\r\n');
                if (i < 0){
                    if (closed)complete(null, data ? 'invalid response':'connection closed', !data);
                    return;
                }
                var head = data.substring(0, i), body = data.substring(i + 4), status = head.match(/^HTTP\/1\.[01] (\d{3})(?: |\r|$)/);
                if (!status){
                    complete(null, 'invalid response');
                    return;
                }
                var code = + status[1];
                if (code !== 200){
                    var retryAfter = head.match(/\r\nRetry-After:\s*([^\r\n]+)/i);
                    var allowRetry = !retryAfter || (/^\d+$/.test(retryAfter[1].trim()) && + retryAfter[1] * 1000 <= UPDATE_RETRY_MS);
                    complete(null, 'HTTP ' + code, allowRetry && (code === 502 || code === 503 || code === 504));
                    return;
                }
                if (/\r\nTransfer-Encoding:/i.test(head)){
                    complete(null, 'invalid response');
                    return;
                }
                var lengths = head.match(/\r\nContent-Length:[^\r\n]*/gi) || [], len = null;
                if (lengths.length){
                    if (lengths.length !== 1 || !/^\r\nContent-Length:\s*\d+\s*$/i.test(lengths[0])){
                        complete(null, 'invalid response');
                        return;
                    }
                    len = + lengths[0].split(':')[1];
                }
                if ((len !== null && len > 64) || body.length > 64){
                    complete(null, 'response too large');
                    return;
                }
                if (len !== null && body.length > len){
                    complete(null, 'invalid response');
                    return;
                }
                if (len !== null && body.length === len)complete(body);
                else if (closed)complete(len === null ? body:null, 'incomplete response');
            }
            if (!schedule(function(){
                complete(null, 'timeout', true);
            }, UPDATE_TIMEOUT_MS))return;
            try{
                var socket = network.createSocket();
                updateSocket = socket;
                socket.on('error', function(){
                    complete(null, 'network', true);
                });
                socket.on('close', function(){
                    inspect(true);
                });
                socket.on('data', function(chunk){
                    if (!active())return;
                    data += String(chunk);
                    if (data.length > 4096){
                        complete(null, 'response too large');
                        return;
                    }
                    inspect(false);
                });
                socket.connect(port, host, function(){
                    if (!active())return;
                    try{
                        socket.write('GET ' + path + ' HTTP/1.0\r\nHost: ' + host + (port === 80 ? '':':' + port) + '\r\nAccept: text/plain\r\nUser-Agent: AutonomousParkAI/' + engines.config.VERSION + '\r\nConnection: close\r\n\r\n');
                    }catch (e){
                        complete(null, 'network', true);
                    }
                });
            }catch (e){
                complete(null, 'network', true);
            }
        }
        attempt(1);
    }

    // Advisory release check: never executes downloaded code, uses no credentials,
    // makes one logical check per park, and reports unknown instead of guessing.
    registerInitializer(624, function () {
        UPDATE_RELEASE_URL = 'https://api.github.com/repos/SIRsparky989/OpenRCT2-Autonomous-Park-AI/releases/latest';
    });

    // Native OpenRCT2 exposes TCP, not HTTPS. This author-operated Railway gateway
    // returns only a public version string from GitHub; downloads remain on GitHub.
    registerInitializer(625, function () {
        UPDATE_HTTP_URL = 'http://maglev.proxy.rlwy.net:22871/parkai.php';
    });

    registerInitializer(626, function () {
        UPDATE_TIMEOUT_MS = 12000;
    });

    registerInitializer(627, function () {
        UPDATE_RETRY_MS = 3500;
    });

    registerInitializer(628, function () {
        updateStarted = false;
    });

    registerInitializer(629, function () {
        updateStatus = 'Update: not checked';
    });

    registerInitializer(630, function () {
        updateSequence = 0;
    });

    registerInitializer(631, function () {
        updateSocket = null;
    });

    registerInitializer(632, function () {
        updateTimer = null;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        checkUpdateOnce: checkUpdateOnce,
        resetUpdateCheck: resetUpdateCheck,
        get updateStarted() { return updateStarted; },
        get updateStatus() { return updateStatus; }
    });
}
