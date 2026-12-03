-- Sample Test Data for LedgerLens (XAMPP / phpMyAdmin)
-- Demo user password is: DemoPassword123!
USE `ledgerlens_db`;

INSERT INTO `users` (`id`, `full_name`, `email`, `password_hash`)
VALUES (1, 'Demo Shopper', 'demo@ledgerlens.local', '$2y$10$7LJvq4F9XqzY6dY8o3lPjeY6R9H2L2h5T0C4O9fG2t5iG3b0nN9aW')
ON DUPLICATE KEY UPDATE `email` = `email`;

INSERT INTO `user_settings` (`user_id`, `default_currency`, `price_alert_threshold_pct`, `monthly_spend_alert_pct`)
VALUES (1, 'KES', 5.00, 20.00)
ON DUPLICATE KEY UPDATE `user_id` = `user_id`;

INSERT INTO `product_categories` (`user_id`, `name`, `is_default`) VALUES
(1, 'Groceries', 1),
(1, 'Food and beverages', 1),
(1, 'Household products', 1),
(1, 'Personal care', 1),
(1, 'Electronics', 1),
(1, 'Clothing', 1),
(1, 'Pharmacy', 1),
(1, 'Cleaning products', 1),
(1, 'Other', 1);

INSERT INTO `stores` (`id`, `user_id`, `name`, `normalized_name`, `store_type`) VALUES
(1, 1, 'Naivas Supermarket', 'naivas supermarket', 'Supermarket'),
(2, 1, 'Carrefour', 'carrefour', 'Supermarket'),
(3, 1, 'Quickmart', 'quickmart', 'Supermarket');

INSERT INTO `products` (`id`, `user_id`, `name`, `normalized_name`, `brand`, `category_id`, `size_value`, `unit`) VALUES
(1, 1, 'Sugar 2kg', 'sugar 2kg', 'Kabras', 1, 2.000, 'kg'),
(2, 1, 'Cooking Oil 1L', 'cooking oil 1l', 'Fresh Fri', 1, 1.000, 'l'),
(3, 1, 'Milk 500ml', 'milk 500ml', 'Brookside', 2, 500.000, 'ml');

INSERT INTO `receipts` (`id`, `user_id`, `store_id`, `store_name`, `receipt_number`, `purchase_date`, `currency`, `subtotal`, `total_amount`, `payment_method`) VALUES
(1, 1, 1, 'Naivas Supermarket', 'NV-2026-8812', '2026-10-15', 'KES', 895.00, 895.00, 'M-Pesa'),
(2, 1, 2, 'Carrefour', 'CF-2026-4410', '2026-11-10', 'KES', 625.00, 625.00, 'Card'),
(3, 1, 1, 'Naivas Supermarket', 'NV-2026-9940', '2026-12-01', 'KES', 955.00, 955.00, 'M-Pesa');

INSERT INTO `receipt_items` (`id`, `receipt_id`, `user_id`, `product_id`, `raw_name`, `quantity`, `unit_price`, `total_price`) VALUES
(1, 1, 1, 1, 'Kabras Sugar 2kg', 1, 280.00, 280.00),
(2, 1, 1, 2, 'Fresh Fri Cooking Oil 1L', 2, 275.00, 550.00),
(3, 1, 1, 3, 'Brookside Milk 500ml', 1, 65.00, 65.00),
(4, 2, 1, 1, 'White Sugar 2KG', 1, 300.00, 300.00),
(5, 2, 1, 2, 'Cooking Oil 1L', 1, 255.00, 255.00),
(6, 2, 1, 3, 'Milk 500ml', 1, 70.00, 70.00),
(7, 3, 1, 1, 'Sugar 2kg', 1, 320.00, 320.00),
(8, 3, 1, 2, 'Cooking Oil 1L', 2, 280.00, 560.00),
(9, 3, 1, 3, 'Milk 500ml', 1, 75.00, 75.00);

INSERT INTO `price_history` (`user_id`, `product_id`, `store_id`, `receipt_id`, `receipt_item_id`, `unit_price`, `quantity`, `total_price`, `currency`, `recorded_date`) VALUES
(1, 1, 1, 1, 1, 280.00, 1, 280.00, 'KES', '2026-10-15'),
(1, 2, 1, 1, 2, 275.00, 2, 550.00, 'KES', '2026-10-15'),
(1, 3, 1, 1, 3, 65.00, 1, 65.00, 'KES', '2026-10-15'),
(1, 1, 2, 2, 4, 300.00, 1, 300.00, 'KES', '2026-11-10'),
(1, 2, 2, 2, 5, 255.00, 1, 255.00, 'KES', '2026-11-10'),
(1, 3, 2, 2, 6, 70.00, 1, 70.00, 'KES', '2026-11-10'),
(1, 1, 1, 3, 7, 320.00, 1, 320.00, 'KES', '2026-12-01'),
(1, 2, 1, 3, 8, 280.00, 2, 560.00, 'KES', '2026-12-01'),
(1, 3, 1, 3, 9, 75.00, 1, 75.00, 'KES', '2026-12-01');

INSERT INTO `notifications` (`user_id`, `type`, `title`, `message`, `product_id`, `receipt_id`, `store_id`, `old_price`, `new_price`, `pct_change`) VALUES
(1, 'price_increase', 'Price Increase: Sugar 2kg', 'PRICE ALERT: The price of Sugar 2kg increased from KES 280.00 to KES 320.00 at Naivas Supermarket. This is an increase of 14.29% compared with your previous purchase.', 1, 3, 1, 280.00, 320.00, 14.29);
