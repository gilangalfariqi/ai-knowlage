<?php

declare(strict_types=1);

namespace SampleRepo;

final class PriceCalculator
{
    public function applyTax(int $amount, float $taxRate = 0.11): int
    {
        return (int) round($amount * (1.0 + $taxRate));
    }
}
