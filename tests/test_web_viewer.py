import os
import shutil
import subprocess

import pytest

from swarm.utils import ROOT


@pytest.fixture
def node():
    executable = shutil.which("node")
    if executable is None:
        if os.environ.get("CI"):
            pytest.fail("Node.js es obligatorio para verificar el visor web en CI")
        pytest.skip("Node.js no está instalado")
    return executable


@pytest.mark.parametrize("protocol", ["file:", "http:"])
def test_2d_fallback_disables_3d_quality(protocol, node):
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


def test_quality_labels_when_postprocessing_is_unavailable(node):
    script = """
const assert = require('node:assert/strict');
const options = {
  'option[value="high"]': {textContent: 'Alta'},
  'option[value="medium"]': {textContent: 'Media'},
};
const elements = {
  view: {value: '3d', querySelector: () => ({})},
  top: {},
  'flight-quality': {querySelector: selector => options[selector]},
  'flight-notice': {},
  cA: {halfFloat: true},
  cB: {halfFloat: false},
};
global.window = {
  Vuelo3D: {
    available: () => true,
    supportsPostprocessing: canvas => canvas.halfFloat,
  },
};
global.document = {getElementById: id => elements[id], addEventListener() {}};
global.location = {protocol: 'http:'};
require(process.argv[1]);
window.Vuelo.enable3D(() => {}, () => true);
elements.view.onchange();
assert.equal(elements['flight-quality'].disabled, false);
assert.equal(options['option[value="high"]'].textContent, 'Alta (sin postprocesado)');
assert.equal(options['option[value="medium"]'].textContent, 'Media (sin postprocesado)');
elements.cB.halfFloat = true;
elements.view.onchange();
assert.equal(options['option[value="high"]'].textContent, 'Alta');
assert.equal(options['option[value="medium"]'].textContent, 'Media');
"""
    subprocess.run([node, "-e", script, os.path.join(ROOT, "docs", "vuelo.js")], check=True)


def test_overhead_shortcut_restores_previous_camera(node):
    script = """
const assert = require('node:assert/strict');
const attrs = {};
const elements = {
  view: {value: '3d', querySelector: () => ({})},
  top: {setAttribute: (key, value) => attrs[key] = value},
  'flight-quality': {},
  'flight-camera': {value: 'orbit'},
  'flight-notice': {},
};
global.window = {};
global.document = {getElementById: id => elements[id], addEventListener() {}};
global.location = {protocol: 'http:'};
require(process.argv[1]);
let updates = 0;
window.Vuelo.enable3D(() => updates++, () => true);
elements.top.onclick();
assert.equal(elements['flight-camera'].value, 'top');
assert.equal(attrs['aria-pressed'], 'true');
elements.top.onclick();
assert.equal(elements['flight-camera'].value, 'orbit');
assert.equal(attrs['aria-pressed'], 'false');
assert.equal(updates, 2);
"""
    subprocess.run([node, "-e", script, os.path.join(ROOT, "docs", "vuelo.js")], check=True)
