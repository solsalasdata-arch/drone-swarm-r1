import os
import shutil
import subprocess

import pytest

from swarm.utils import ROOT


def test_disk_view_disables_3d_quality():
    node = shutil.which("node")
    if node is None:
        if os.environ.get("CI"):
            pytest.fail("Node.js es obligatorio para verificar el visor web en CI")
        pytest.skip("Node.js no está instalado")
    script = """
const assert = require('node:assert/strict');
const elements = {
  view: {value: '3d', querySelector: () => ({})},
  top: {disabled: false},
  'flight-quality': {disabled: false},
  'flight-notice': {hidden: true},
};
global.window = {};
global.document = {getElementById: id => elements[id], addEventListener() {}};
global.location = {protocol: 'file:'};
require(process.argv[1]);
let updates = 0;
window.Vuelo.enable3D(() => updates++, () => true);
assert.equal(elements.view.value, 'flight');
assert.equal(elements['flight-quality'].disabled, true);
assert.equal(elements['flight-notice'].hidden, false);
assert.equal(updates, 1);
"""
    subprocess.run([node, "-e", script, os.path.join(ROOT, "docs", "vuelo.js")], check=True)
