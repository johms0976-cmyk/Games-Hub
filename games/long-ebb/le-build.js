'use strict';
/* The Long Ebb — THE build number, set here and nowhere else.
 *
 * Bump it after any change to a script, a page or the manifest. The copy on
 * GitHub Pages answers from its own cache first, so a change without a bump is
 * never seen there. It names that cache, rides inside every save, and is in the
 * one-phone menu's small print, so "which version is this phone on?" has an
 * answer. The pictures have a version of their own, in art-list.js. */
(function (root) {
  root.LE_BUILD = '2026-12-20.1';
})(typeof self !== 'undefined' ? self : this);
