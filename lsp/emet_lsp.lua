-- Native LSP config (nvim 0.11+), auto-enabled by plugin/emet.lua.
-- Override the binary location per machine with:
--   vim.lsp.config("emet_lsp", { cmd = { "/absolute/path/to/emet-lsp" } })
return {
  cmd = { "emet-lsp" },
  filetypes = { "emet" },
  root_markers = { "emet.json", ".git" },
}
