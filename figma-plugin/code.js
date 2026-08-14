/* ============================================================
   Footy Badge Kit — Figma plugin (main thread)
   - Auth is gated in the UI; this thread persists the auth flag
     in clientStorage so login survives across sessions.
   - Inserts badge SVGs onto the canvas (optionally as components).
   - Builds a component SET (variants) so instances can be switched
     from the right-hand properties panel.
   ============================================================ */

figma.showUI(__html__, { width: 360, height: 560, themeColors: true });

var AUTH_KEY = 'fbk_authed';

function centreOn(node) {
  var c = figma.viewport.center;
  node.x = Math.round(c.x - node.width / 2);
  node.y = Math.round(c.y - node.height / 2);
}

function makeComponent(name, svg) {
  var svgNode = figma.createNodeFromSvg(svg);
  var comp = figma.createComponent();
  comp.resizeWithoutConstraints(svgNode.width || 128, svgNode.height || 128);
  comp.name = name;
  comp.appendChild(svgNode);
  svgNode.x = 0; svgNode.y = 0;
  return comp;
}

figma.ui.onmessage = async function (msg) {
  try {
    if (msg.type === 'init') {
      var authed = await figma.clientStorage.getAsync(AUTH_KEY);
      figma.ui.postMessage({ type: 'auth-state', authed: !!authed });
      return;
    }

    if (msg.type === 'set-auth') {
      await figma.clientStorage.setAsync(AUTH_KEY, true);
      return;
    }

    if (msg.type === 'logout') {
      await figma.clientStorage.setAsync(AUTH_KEY, false);
      return;
    }

    if (msg.type === 'add-badge') {
      var target;
      if (msg.asComponent) {
        target = makeComponent(msg.name, msg.svg);
      } else {
        target = figma.createNodeFromSvg(msg.svg);
        target.name = msg.name;
      }
      figma.currentPage.appendChild(target);
      centreOn(target);
      figma.currentPage.selection = [target];
      figma.viewport.scrollAndZoomIntoView([target]);
      figma.notify('Added ' + msg.name);
      figma.ui.postMessage({ type: 'done', message: 'Added ' + msg.name });
      return;
    }

    if (msg.type === 'build-variants') {
      var items = msg.items || [];
      if (!items.length) { figma.notify('Nothing to build'); return; }
      figma.notify('Building ' + items.length + ' badges…');
      var comps = [];
      for (var i = 0; i < items.length; i++) {
        // "Team=<club>" gives the set a "Team" variant property
        comps.push(makeComponent('Team=' + items[i].name, items[i].svg));
      }
      var set = figma.combineAsVariants(comps, figma.currentPage);
      set.name = msg.label || 'Footy Badges';
      try {
        set.layoutMode = 'HORIZONTAL';
        set.layoutWrap = 'WRAP';
        set.primaryAxisSizingMode = 'AUTO';
        set.counterAxisSizingMode = 'AUTO';
        set.itemSpacing = 20;
        set.counterAxisSpacing = 20;
        set.paddingLeft = set.paddingRight = set.paddingTop = set.paddingBottom = 28;
        set.maxWidth = 900;
      } catch (e) { /* layout props best-effort */ }
      centreOn(set);
      figma.currentPage.selection = [set];
      figma.viewport.scrollAndZoomIntoView([set]);
      figma.notify('Built component set: ' + set.name + ' (' + items.length + ')');
      figma.ui.postMessage({ type: 'done', message: 'Built “' + set.name + '” — ' + items.length + ' variants' });
      return;
    }
  } catch (err) {
    var m = (err && err.message) ? err.message : String(err);
    figma.notify('Error: ' + m, { error: true });
    figma.ui.postMessage({ type: 'error', message: m });
  }
};
