# frozen_string_literal: true

# Demo documents are public layout previews, not claims about real work or views.
# Keep them out of search engine indexes until they are replaced with real content.
Jekyll::Hooks.register :documents, :post_render do |document|
  next unless document.data["demo"]
  next unless document.output&.include?("</head>")

  meta = %(<meta name="robots" content="noindex, nofollow">\n)
  document.output.sub!("</head>", "#{meta}</head>")
end
