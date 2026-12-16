INSERT INTO products (id, name, category, price_cents, stock, image, alt, detail, badge, description) VALUES
  (1, 'Dune Mug', 'Ceramics', 2800, 30, 'assets/dune-mug.jpg', 'Ivory speckled ceramic mug on travertine', 'Speckled stoneware', 'Bestseller', 'A softly rounded stoneware mug with a generous loop handle and a speckled glaze. Made for the first quiet cup of the day.'),
  (2, 'Moss Throw', 'Textiles', 6800, 24, 'assets/moss-throw.jpg', 'Moss-green cotton throw draped over a walnut stool', 'Woven cotton', '', 'Textured woven cotton in a grounding shade of moss. A soft layer for the end of the bed or the arm of the sofa.'),
  (3, 'Forma Vase', 'Decor', 4200, 20, 'assets/forma-vase.jpg', 'Sculptural terracotta vase on a pale plinth', 'Matte terracotta', 'New', 'An asymmetrical terracotta silhouette with a softly matte finish. Display it on its own or with a few dried stems.'),
  (4, 'Halo Lamp', 'Lighting', 12400, 12, 'assets/halo-lamp.jpg', 'Opal glass mushroom lamp on a dark wooden base', 'Opal glass and walnut', '', 'A rounded opal shade and walnut base that cast a soft, diffuse glow. Sized for a bedside table or reading corner.')
ON DUPLICATE KEY UPDATE id = products.id;
