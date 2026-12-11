import os
import shutil
import subprocess

import pytest

from swarm.utils import ROOT


@pytest.mark.parametrize("protocol", ["file:", "http:"])
def test_2d_fallback_disables_3d_quality(protocol):
    node = shutil.which("node")
    if node is None:
        if os.environ.get("CI"):
            pytest.fail("Node.js es obligatorio para verificar el visor web en CI")
        pytest.skip("Node.js no está instalado")
    script = """
const assert = require('node:assert/strict');
const elements = {
  view: {value: '3d', querySelector: () => option},
  top: {disabled: false},
  'flight-quality': {disabled: false},
  'flight-notice': {hidden: true},
};
const option = {disabled: false}, listeners = {};
global.window = {};
global.document = {
  getElementById: id => elements[id],
  addEventListener: (event, listener) => { listeners[event] = listener; },
};
global.location = {protocol: process.argv[2]};
require(process.argv[1]);
let updates = 0;
window.Vuelo.enable3D(() => updates++, () => true);
if (global.location.protocol === 'http:') listeners.flight3dfallback();
assert.equal(elements.view.value, 'flight');
assert.equal(option.disabled, true);
assert.equal(elements.top.disabled, true);
assert.equal(elements['flight-quality'].disabled, true);
assert.equal(elements['flight-notice'].hidden, false);
assert.equal(updates, 1);
"""
    subprocess.run([node, "-e", script, os.path.join(ROOT, "docs", "vuelo.js"), protocol], check=True)
