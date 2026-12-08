import React from 'react';

const OrderPaymentIds = ({ order, className = '' }) => {
  if (!order) return null;

  const orderId = order._id;
  const rzpOrderId = order.razorpayOrderId;
  const rzpPaymentId = order.razorpayPaymentId;

  if (!orderId && !rzpOrderId && !rzpPaymentId) return null;

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-600 ${className}`}>
      {orderId && (
        <span>
          <span className="font-sans font-bold uppercase text-slate-400 mr-1">Order ID:</span>
          <span className="font-bold text-slate-800">{orderId}</span>
        </span>
      )}
      {rzpOrderId && (
        <span>
          <span className="font-sans font-bold uppercase text-slate-400 mr-1">RZP Order:</span>
          <span className="font-bold text-slate-800">{rzpOrderId}</span>
        </span>
      )}
      {rzpPaymentId && (
        <span>
          <span className="font-sans font-bold uppercase text-slate-400 mr-1">RZP Payment:</span>
          <span className="font-bold text-emerald-700">{rzpPaymentId}</span>
        </span>
      )}
    </div>
  );
};

export default OrderPaymentIds;
