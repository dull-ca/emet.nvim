vim.filetype.add({ extension = { emet = "emet" } })

-- lsp/emet_lsp.lua supplies the config; enabling is all that's left to do.
if vim.lsp.enable then
  vim.lsp.enable("emet_lsp")
end

local install_info = {
  url = "https://github.com/dull-ca/emet.nvim",
  -- `files` is read by the legacy master branch only; the main rewrite
  -- builds from grammar.js via the tree-sitter CLI and ignores it.
  files = { "src/parser.c", "src/scanner.c" },
  branch = "main",
}

-- Registration must be repeatable, never once-only: nvim-treesitter's main
-- branch resets its parsers module on install/update and fires `User TSUpdate`
-- as the hook for re-applying user parser registrations.
local function register()
  local ok, parsers = pcall(require, "nvim-treesitter.parsers")
  if not ok then
    return
  end
  if parsers.get_parser_configs then
    -- nvim-treesitter master (legacy API)
    parsers.get_parser_configs().emet = {
      install_info = install_info,
      filetype = "emet",
    }
  else
    -- nvim-treesitter main: the module *is* the parser table.
    parsers.emet = { install_info = install_info }
  end
end

register()

vim.api.nvim_create_autocmd("User", {
  pattern = "TSUpdate",
  callback = register,
})

vim.api.nvim_create_autocmd("User", {
  pattern = "LazyLoad",
  callback = function(ev)
    if ev.data == "nvim-treesitter" then
      register()
    end
  end,
})

vim.api.nvim_create_autocmd("FileType", {
  pattern = "emet",
  callback = function()
    register()
    -- The main branch no longer auto-starts highlighting.
    pcall(vim.treesitter.start)
  end,
})
