/*
 * Autonomous Park AI v0.22.0 – ui/panelFramework
 * Owns panel framework responsibilities.
 * Explicit dependencies: mainWindow, moduleWindow, parkState, researchWindow
 * Private variables and functions remain in this motor closure.
 */
function createPanelFrameworkMotor(engines, registerInitializer) {
    "use strict";

    // Shared park status (initialized once by the parkState motor).
    var state;
    registerInitializer(7.5, function () { state = engines.parkState.state; });

    var panelInfo;
    var monitorRows;
    var researchRows;

    function fitPanel(preferred){
        var sw = typeof ui.width === 'number' && ui.width > 0 ? ui.width:1024,
        sh = typeof ui.height === 'number' && ui.height > 0 ? ui.height:768;
        // Reserve top/bottom game toolbars and leave a few pixels of drag space.
        var margin = sh >= 270 ? 32:22, h = Math.min(preferred, Math.max(145, sh - margin * 2)), w = Math.min(320, Math.max(180, sw - 12));
        return {width:w, height:h, x:Math.max(0, Math.floor((sw - w) / 2)), y:Math.max(0, Math.floor((sh - h) / 2))};
    }

    function scalePanelWidget(w, fit){
        var x = w.x, right = w.x + w.width;
        w.x = Math.round(x * fit.width / 320);
        w.width = Math.max(1, Math.round(right * fit.width / 320) - w.x);
        return w;
    }

    function showExisting(w){
        if (w && typeof w.bringToFront === 'function')w.bringToFront();
    }

    function setPanelPage(id, page){
        var inf = panelInfo[id], w = inf && state[id];
        if (!inf || !w)return;
        inf.page = Math.max(0, Math.min(inf.pages.length - 1, page));
        inf.pages.forEach(function(p, i){
            p.widgets.forEach(function(d){
                var q = w.findWidget(d.name);
                if (q)q.isVisible = i === inf.page;
            });
        });
        var title = w.findWidget(id + 'PageTitle'), prev = w.findWidget(id + 'Prev'), next = w.findWidget(id + 'Next');
        if (title)title.text = inf.pages[inf.page].title + ' ' + (inf.page + 1) + '/' + inf.pages.length;
        if (prev)prev.isDisabled = inf.page === 0;
        if (next)next.isDisabled = inf.page === inf.pages.length - 1;
        if (id === 'researchWindow'){
            var view = w.findWidget('rdView');
            if (view)view.text = inf.page === 0 ? 'Settings':'Show decisions';
            engines.researchWindow.refreshResearch();
        }else if (id === 'window')engines.mainWindow.refresh(); else if (id === 'modulesWindow')engines.moduleWindow.refreshModules();
    }

    // A group is broken into additional pages on very short displays, rather than
    // reducing tap targets or allowing labels/controls to overflow the window.
    function groupedPages(groups, top, bottom){
        var pages = [];
        groups.forEach(function(g){
            var ws = [], y = top;
            function flush(){
                if (ws.length){
                    pages.push({title:g.title, widgets:ws});
                    ws = [];
                    y = top;
                }
            }
            g.rows.forEach(function(row){
                var height = 0;
                row.forEach(function(d){
                    height = Math.max(height, d.height);
                });
                if (ws.length && y + height > bottom)flush();
                row.forEach(function(d){
                    d.y = y;
                    ws.push(d);
                });
                y += height + 3;
            });
            flush();
        });
        return pages;
    }

    function openPaged(id, classification, title, fit, fixed, pages){
        if (state[id]){
            showExisting(state[id]);
            return;
        }
        var bar = fit.height - 32, ws = fixed.slice(), inf = {pages:pages, page:0, fit:fit};
        ws.push(engines.mainWindow.button(id + 'Prev', 'Menu prev', 8, bar, 76, function(){
            setPanelPage(id, inf.page - 1);
        }));
        ws.push({type:'label', name:id + 'PageTitle', x:88, y:bar + 7, width:144, height:12, text:'', textAlign:'centred'});
        ws.push(engines.mainWindow.button(id + 'Next', 'Menu next', 236, bar, 76, function(){
            setPanelPage(id, inf.page + 1);
        }));
        pages.forEach(function(p, i){
            p.widgets.forEach(function(d){
                d.isVisible = i === 0;
                ws.push(d);
            });
        });
        panelInfo[id] = inf;
        state[id] = ui.openWindow({classification:classification, title:title, width:fit.width, height:fit.height, x:fit.x, y:fit.y, widgets:ws.map(function(w){
                return scalePanelWidget(w, fit);
            }), onClose:function(){
                state[id] = null;
                delete panelInfo[id];
        }});
        setPanelPage(id, 0);
    }

    function listView(name, y, height, fit){
        return {type:'listview', name:name, x:8, y:y, width:304, height:height, scrollbars:'vertical', showColumnHeaders:false, canSelect:false, isStriped:true, columns:[{width:Math.max(100, fit.width - 30)}], items:[]};
    }

    function updateList(w, name, lines){
        var l = w && w.findWidget(name);
        if (!l || l.isVisible === false)return;
        // Setting items can reset the native scrollbar. Only replace changed content.
        var value = lines.join('\n'), key = name + 'List';
        if (panelInfo[key] !== value){
            panelInfo[key] = value;
            l.items = lines.map(function(line){
                return [line];
            });
        }
    }

    function wrapText(lines, width){
        var out = [], limit = Math.max(16, Math.floor((width - 28) / 6));
        lines.forEach(function(line){
            var v = String(line);
            while (v.length > limit){
                var i = v.lastIndexOf(' ', limit);
                if (i < Math.floor(limit / 3))i = limit;
                out.push(v.substring(0, i));
                v = '  ' + v.substring(i).replace(/^ +/, '');
            }
            out.push(v);
        });
        return out;
    }

    // UI: use game-logical screen dimensions, not device pixels. All controls
    // are in a fixed-height window with touch-sized navigation; list views can scroll.
    registerInitializer(597, function () {
        panelInfo = {};
    });

    registerInitializer(598, function () {
        monitorRows = 10;
    });

    registerInitializer(599, function () {
        researchRows = 8;
    });

    // Public motor interface. Non-exported members cannot be accessed by other motors.
    return Object.freeze({
        fitPanel: fitPanel,
        groupedPages: groupedPages,
        listView: listView,
        get monitorRows() { return monitorRows; },
        set monitorRows(value) { monitorRows = value; },
        openPaged: openPaged,
        get panelInfo() { return panelInfo; },
        get researchRows() { return researchRows; },
        set researchRows(value) { researchRows = value; },
        scalePanelWidget: scalePanelWidget,
        setPanelPage: setPanelPage,
        showExisting: showExisting,
        updateList: updateList,
        wrapText: wrapText
    });
}
