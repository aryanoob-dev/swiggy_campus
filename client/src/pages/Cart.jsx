/**
 * Cart.jsx
 * Displays cart items with quantity steppers, itemized bill (including flat ₹20 delivery fee),
 * Cash-on-Delivery checkout form, and order placement.
 */

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { request } from '../api';
import { useAuth } from '../AuthContext';
import { useCart } from '../CartContext';

const DELIVERY_FEE = 20;

export default function Cart() {
  const { user, isAuthenticated } = useAuth();
  const {
    cart,
    itemTotal,
    deliveryPlace,
    setDeliveryPlace,
    addItem,
    removeItem,
    clearCart,
  } = useCart();

  const [placeInput, setPlaceInput] = useState(deliveryPlace || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();

  if (cart.items.length === 0) {
    return (
      <div className="container">
        <div className="empty-state">
          <h3>Your cart is empty</h3>
          <p>Add delicious dishes from a campus restaurant to get started.</p>
          <Link to="/" className="btn btn-primary">
            Browse Restaurants
          </Link>
        </div>
      </div>
    );
  }

  const grandTotal = itemTotal + DELIVERY_FEE;

  async function handlePlaceOrder(e) {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate('/login', { state: { from: '/cart' } });
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const trimmedPlace = placeInput.trim();
      if (trimmedPlace) {
        setDeliveryPlace(trimmedPlace);
      }

      const created = await request('/orders', {
        method: 'POST',
        body: JSON.stringify({
          restaurantId: cart.restaurantId,
          items: cart.items.map((item) => ({
            menuItemId: item.menuItemId,
            quantity: item.quantity,
          })),
          deliveryPlace: trimmedPlace,
          phone: phone.trim(),
          note: note.trim(),
        }),
      });

      clearCart();
      navigate(`/orders/${created.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <h1 className="section-title">Checkout</h1>

      <div className="cart-layout">
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
            }}
          >
            <div>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-grey)' }}>
                Ordering from
              </span>
              <h3>{cart.restaurantName}</h3>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={clearCart}
            >
              Clear Cart
            </button>
          </div>

          {cart.items.map((item) => (
            <div key={item.menuItemId} className="cart-item-row">
              <div className="cart-item-left">
                <div className={`veg-mark ${item.isVeg ? '' : 'non-veg'}`}>
                  <span />
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>{item.name}</div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-grey)' }}>
                    ₹{item.price} each
                  </div>
                </div>
              </div>

              <div className="stepper">
                <button
                  type="button"
                  onClick={() => removeItem(item.menuItemId)}
                >
                  −
                </button>
                <span>{item.quantity}</span>
                <button
                  type="button"
                  onClick={() =>
                    addItem(
                      { id: cart.restaurantId, name: cart.restaurantName },
                      {
                        id: item.menuItemId,
                        name: item.name,
                        price: item.price,
                        is_veg: item.isVeg,
                      }
                    )
                  }
                >
                  +
                </button>
              </div>

              <div style={{ minWidth: 64, textAlign: 'right', fontWeight: 700 }}>
                ₹{item.price * item.quantity}
              </div>
            </div>
          ))}

          <div style={{ marginTop: 18 }}>
            <div className="bill-row">
              <span>Item Total</span>
              <span>₹{itemTotal}</span>
            </div>
            <div className="bill-row">
              <span>Campus Delivery Fee</span>
              <span>₹{DELIVERY_FEE}</span>
            </div>
            <div className="bill-total">
              <span>To Pay</span>
              <span>₹{grandTotal}</span>
            </div>
            <p className="muted small-text" style={{ marginTop: 8 }}>
              Pay on delivery: cash or UPI to the delivery person. Online payment is not available yet.
            </p>
          </div>
        </div>

        <div className="card">
          <h3 style={{ marginBottom: 14 }}>Delivery Details</h3>

          {error && <div className="alert-error">{error}</div>}

          <form onSubmit={handlePlaceOrder}>
            <div className="form-group">
              <label htmlFor="delivery-place">Hostel / Block / Room</label>
              <input
                id="delivery-place"
                maxLength={200}
                type="text"
                required
                value={placeInput}
                onChange={(e) => setPlaceInput(e.target.value)}
                placeholder="Hostel B, Block 2, Room 214"
              />
            </div>

            <div className="form-group">
              <label htmlFor="delivery-phone">Phone Number</label>
              <input
                id="delivery-phone"
                maxLength={15}
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
              />
            </div>

            <div className="form-group">
              <label htmlFor="delivery-note">Cooking / Delivery Note (optional)</label>
              <textarea
                id="delivery-note"
                maxLength={300}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Less spicy, call on arrival..."
              />
            </div>

            <div className="cod-box">💵 Payment Method: Cash on Delivery</div>

            {!isAuthenticated ? (
              <div>
                <p
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--text-grey)',
                    marginBottom: 10,
                  }}
                >
                  Please log in as a student to place this order.
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  onClick={() => navigate('/login', { state: { from: '/cart' } })}
                >
                  Login to Place Order
                </button>
              </div>
            ) : user.role !== 'customer' ? (
              <div className="alert-error">
                Logged in as a restaurant owner. Switch to a customer account to place orders.
              </div>
            ) : (
              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={submitting}
              >
                {submitting ? 'Placing Order...' : `Place Order • ₹${grandTotal}`}
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
