<?php

declare(strict_types=1);

namespace SampleRepo;

final class OrderService
{
    public function __construct(private readonly PriceCalculator $calculator)
    {
    }

    /**
     * @param list<array{sku: string, price: int, qty: int}> $items
     */
    public function createOrderTotal(array $items): int
    {
        $subtotal = 0;
        foreach ($items as $item) {
            $subtotal += $item['price'] * $item['qty'];
        }

        return $this->calculator->applyTax($subtotal);
    }
}
