vim.filetype.add({ extension = { emet = "emet" } })

local ok, parsers = pcall(require, "nvim-treesitter.parsers")
if not ok then
  return
end

local parser_configs = parsers.get_parser_configs()
parser_configs.emet = {
  install_info = {
    url = "https://codeberg.org/dull/emet.nvim",
    files = { "src/parser.c", "src/scanner.c" },
    branch = "main",
  },
  filetype = "emet",
}
